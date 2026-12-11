"""Train a value network that scores a board at the hand-over inside a Hard playout.

Reads the shards written by collect.ts (X.u8, Y.f32, K.i32 under <data>/<game type>/<shard>/),
holds out whole games by seed, fits a refitted linear model and several network shapes,
reports held-out error, and exports the chosen network for TypeScript.

    python train.py <data dir> <out dir> [--shapes deepsets-32x64] [--epochs 8] [--export deepsets-32x64]
"""

import argparse
import base64
import json
import math
import struct
import time
from pathlib import Path

import numpy as np
import torch
from torch import nn

GAME_TYPES = ["sevens", "gutter-bowl", "street-bowl", "beach-bowl"]
SLOTS = 8
FEATURE_NAMES = [
    "half2", "turns", "lead", "ours", "oursTurns", "oursToGoal", "oursMarks", "oursCorners", "oursInReach",
    "theirs", "theirsTurns", "theirsToGoal", "theirsMarkers", "theirsInReach", "loose", "looseNearer",
    "standingOurs", "standingTheirs", "outOurs", "outTheirs", "rerollsOurs", "rerollsTheirs", "leaderGap", "centre",
    "oursAtEnd", "oursInReachAtEnd", "oursToGoalAtEnd", "goneOurs", "goneTheirs", "driveOver", "receiveNext",
]
FEATURES = len(FEATURE_NAMES)
Y_WIDTH = 3 + FEATURES
K_WIDTH = 3


GLOBALS = 25
SLOT_BYTES = 61
ROW_BYTES = GLOBALS + 2 * SLOTS * SLOT_BYTES


def layout(row_bytes):
    slot, rest = divmod(row_bytes - GLOBALS, 2 * SLOTS)
    if rest:
        raise ValueError(f"cannot split a row of {row_bytes} bytes")
    return GLOBALS, slot


def load(data_dir):
    xs, ys, ks = [], [], []
    for shard in sorted(Path(data_dir).glob("*/*")):
        x_file = shard / "X.u8"
        if not x_file.exists():
            continue
        y = np.fromfile(shard / "Y.f32", dtype=np.float32).reshape(-1, Y_WIDTH)
        k = np.fromfile(shard / "K.i32", dtype=np.int32).reshape(-1, K_WIDTH)
        x = np.fromfile(x_file, dtype=np.uint8)
        rows = min(len(y), len(k), x.size // ROW_BYTES)
        if rows == 0:
            continue
        if rows != len(y) or rows != len(k):
            print(f"{shard}: kept the first {rows} rows of a shard still being written", flush=True)
        xs.append(x[:rows * ROW_BYTES].reshape(rows, ROW_BYTES))
        ys.append(y[:rows])
        ks.append(k[:rows])
    return np.concatenate(xs), np.concatenate(ys), np.concatenate(ks)


def seeds_of(k):
    return k[:, 0].view(np.uint32).astype(np.int64)


def split(k):
    last = seeds_of(k) % 10
    return last == 0, last == 1, last >= 2


class DeepSets(nn.Module):
    def __init__(self, globals_size, slot_size, slot_width, head_width, scale):
        super().__init__()
        self.globals_size = globals_size
        self.slot_size = slot_size
        self.register_buffer("slot_scale", torch.tensor(scale["slot"], dtype=torch.float32))
        self.register_buffer("head_shift", torch.tensor(scale["head_shift"], dtype=torch.float32))
        self.register_buffer("head_scale", torch.tensor(scale["head_scale"], dtype=torch.float32))
        self.ours = nn.Sequential(nn.Linear(slot_size, slot_width), nn.ReLU(), nn.Linear(slot_width, slot_width), nn.ReLU())
        self.theirs = nn.Sequential(nn.Linear(slot_size, slot_width), nn.ReLU(), nn.Linear(slot_width, slot_width), nn.ReLU())
        extra = globals_size + FEATURES + 1
        self.head = nn.Sequential(
            nn.Linear(4 * slot_width + extra, head_width), nn.ReLU(),
            nn.Linear(head_width, head_width), nn.ReLU(),
            nn.Linear(head_width, 1),
        )

    def pool(self, phi, slots):
        present = slots[:, :, :1]
        hidden = phi(slots / self.slot_scale) * present
        return torch.cat([hidden.sum(1), hidden.max(1).values], 1)

    def forward(self, x, f, base):
        g = self.globals_size
        team = SLOTS * self.slot_size
        ours = x[:, g:g + team].reshape(-1, SLOTS, self.slot_size)
        theirs = x[:, g + team:].reshape(-1, SLOTS, self.slot_size)
        extra = (torch.cat([x[:, :g], f, base[:, None]], 1) - self.head_shift) / self.head_scale
        z = torch.cat([self.pool(self.ours, ours), self.pool(self.theirs, theirs), extra], 1)
        return base + self.head(z)[:, 0]


class Flat(nn.Module):
    def __init__(self, inputs, width, scale):
        super().__init__()
        self.register_buffer("shift", torch.tensor(scale["flat_shift"], dtype=torch.float32))
        self.register_buffer("scale", torch.tensor(scale["flat_scale"], dtype=torch.float32))
        self.net = nn.Sequential(
            nn.Linear(inputs, width), nn.ReLU(),
            nn.Linear(width, width // 2), nn.ReLU(),
            nn.Linear(width // 2, 1),
        )

    def forward(self, x, f, base):
        z = (torch.cat([x, f, base[:, None]], 1) - self.shift) / self.scale
        return base + self.net(z)[:, 0]


def scales(x, f, base, globals_size, slot_size, train):
    pick = np.random.default_rng(3).choice(np.flatnonzero(train), size=min(200000, int(train.sum())), replace=False)
    train = np.sort(pick)
    xt = x[train]
    slot_max = xt[:, globals_size:].reshape(-1, slot_size).max(0).astype(np.float32)
    slot = np.maximum(slot_max, 1.0)
    slot[0] = 1.0
    head_in = np.concatenate([xt[:, :globals_size].astype(np.float32), f[train], base[train, None]], 1)
    flat_in = np.concatenate([xt.astype(np.float32), f[train], base[train, None]], 1)
    def stats(a):
        sd = a.std(0)
        return a.mean(0), np.where(sd > 1e-6, sd, 1.0)
    head_shift, head_scale = stats(head_in)
    flat_shift, flat_scale = stats(flat_in)
    return {"slot": slot, "head_shift": head_shift, "head_scale": head_scale,
            "flat_shift": flat_shift, "flat_scale": flat_scale}


def batches(n, size, generator):
    order = torch.randperm(n, generator=generator)
    for at in range(0, n, size):
        yield order[at:at + size]


def predict(model, tensors, rows, device, size=65536):
    x, f, base, _ = tensors
    out = []
    model.eval()
    with torch.no_grad():
        for at in range(0, len(rows), size):
            idx = rows[at:at + size]
            out.append(model(x[idx].to(device).float(), f[idx].to(device), base[idx].to(device)).cpu())
    return torch.cat(out).numpy()


def train_model(model, tensors, rows, device, settings, log):
    epochs, lr, weight_decay = settings
    train_rows, val_rows = rows
    x, f, base, y = tensors
    optimiser = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=weight_decay)
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(optimiser, epochs)
    generator = torch.Generator().manual_seed(7)
    best = (math.inf, None)
    for epoch in range(epochs):
        model.train()
        for idx in batches(len(train_rows), 4096, generator):
            r = train_rows[idx.to(device)]
            pred = model(x[r].to(device).float(), f[r].to(device), base[r].to(device))
            loss = ((pred - y[r].to(device)) ** 2).mean()
            optimiser.zero_grad()
            loss.backward()
            optimiser.step()
        schedule.step()
        val = float(((predict(model, tensors, val_rows, device) - y[val_rows].cpu().numpy()) ** 2).mean())
        log(f"  epoch {epoch + 1}: validation mse {val:.5f}")
        if val < best[0]:
            best = (val, {k: v.detach().clone() for k, v in model.state_dict().items()})
    model.load_state_dict(best[1])
    return best[0]


def linear_refit(f, base, y, train):
    design = np.concatenate([np.ones((len(f), 1), np.float32), f], 1).astype(np.float64)
    a = design[train]
    w = np.linalg.solve(a.T @ a + np.eye(a.shape[1]) * 1e-3, a.T @ y[train].astype(np.float64))
    return design @ w, w


def refit_weights(w):
    weights = {"bias": float(w[0])}
    for name, value in zip(FEATURE_NAMES, w[1:]):
        weights[name] = float(value) - (1.0 if name == "lead" else 0.0)
    return weights


def metrics(pred, y, groups):
    out = {}
    for name, mask in groups.items():
        err = pred[mask] - y[mask]
        var = y[mask].var()
        mse = float((err ** 2).mean())
        out[name] = {"rows": int(mask.sum()), "rmse": math.sqrt(mse), "mae": float(np.abs(err).mean()),
                     "r2": float(1 - mse / var) if var > 0 else 0.0}
    return out


def fold_slot(layer, scale):
    weight = layer.weight.detach().cpu().numpy() / scale[None, :]
    return weight, layer.bias.detach().cpu().numpy()


def fold_head(layer, shift, scale, pooled):
    weight = layer.weight.detach().cpu().numpy().copy()
    bias = layer.bias.detach().cpu().numpy().copy()
    tail = weight[:, pooled:] / scale[None, :]
    bias = bias - tail @ shift
    weight[:, pooled:] = tail
    return weight, bias


def export(model, slot_width, head_width, path):
    parts = []
    for phi in (model.ours, model.theirs):
        parts += [fold_slot(phi[0], model.slot_scale.cpu().numpy()), (phi[2].weight.detach().cpu().numpy(), phi[2].bias.detach().cpu().numpy())]
    parts.append(fold_head(model.head[0], model.head_shift.cpu().numpy(), model.head_scale.cpu().numpy(), 4 * slot_width))
    parts += [(model.head[i].weight.detach().cpu().numpy(), model.head[i].bias.detach().cpu().numpy()) for i in (2, 4)]
    flat = np.concatenate([np.concatenate([w.reshape(-1), b.reshape(-1)]) for w, b in parts]).astype("<f4")
    data = base64.b64encode(flat.tobytes()).decode("ascii")
    path.write_text(
        "export const VALUE_NET = {\n"
        f"  slotWidth: {slot_width},\n"
        f"  headWidth: {head_width},\n"
        f"  gameTypes: {json.dumps(GAME_TYPES)},\n"
        f"  data: \"{data}\",\n"
        "} as const;\n"
    )
    return flat.size


def groups_for(x, k, globals_size, slot_size, test):
    carrier = np.zeros(len(x), bool)
    for slot in range(SLOTS):
        at = globals_size + slot * slot_size
        carrier |= (x[:, at + 11] == 1) & (x[:, at + 16] >= 2)
    groups = {"all": test, "carrier exposed": test & carrier}
    for i, name in enumerate(GAME_TYPES):
        groups[name] = test & (k[:, 1] == i)
    return groups


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("data")
    parser.add_argument("out")
    parser.add_argument("--epochs", type=int, default=12)
    parser.add_argument("--export", default="")
    parser.add_argument("--lr", type=float, default=1e-3)
    parser.add_argument("--weight-decay", type=float, default=1e-2)
    parser.add_argument("--shapes", default="deepsets-32x64,deepsets-64x128,flat-512")
    args = parser.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    report_lines = []
    def log(line):
        print(line, flush=True)
        report_lines.append(line)

    started = time.time()
    x, y_all, k = load(args.data)
    globals_size, slot_size = layout(x.shape[1])
    y, base, f = y_all[:, 0], y_all[:, 1], y_all[:, 2:2 + FEATURES]
    test, val, train = split(k)
    log(f"rows {len(x)}: train {train.sum()}, validation {val.sum()}, test {test.sum()}; games {len(np.unique(seeds_of(k)))}; row bytes {x.shape[1]}")
    log(f"load {time.time() - started:.1f}s")
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    log(f"device {device} {torch.cuda.get_device_name(0) if device.type == 'cuda' else ''}")

    tensors = tuple(torch.from_numpy(a).to(device) for a in (x, f, base, y))
    rows = (torch.from_numpy(np.flatnonzero(train)).to(device), torch.from_numpy(np.flatnonzero(val)).to(device))
    test_rows = torch.from_numpy(np.flatnonzero(test)).to(device)
    scale = scales(x, f, base, globals_size, slot_size, train)
    groups = groups_for(x, k, globals_size, slot_size, test)

    refit_pred, refit_w = linear_refit(f, base, y, train)
    (out / "refit.json").write_text(json.dumps(refit_weights(refit_w), indent=2))
    results = {"evaluate(B)": metrics(base, y, groups), "linear refit": metrics(refit_pred, y, groups)}
    timings = {}
    models = {}
    for shape in [shape for shape in args.shapes.split(",") if shape]:
        kind, size = shape.split("-")
        torch.manual_seed(11)
        if kind == "deepsets":
            slot_width, head_width = (int(v) for v in size.split("x"))
            model = DeepSets(globals_size, slot_size, slot_width, head_width, scale).to(device)
        else:
            model = Flat(x.shape[1] + FEATURES + 1, int(size), scale).to(device)
        params = sum(p.numel() for p in model.parameters())
        log(f"{shape}: {params} parameters")
        t0 = time.time()
        train_model(model, tensors, rows, device, (args.epochs, args.lr, args.weight_decay), log)
        timings[shape] = {"seconds": time.time() - t0, "parameters": params}
        pred = np.zeros(len(x), np.float32)
        pred[test] = predict(model, tensors, test_rows, device)
        results[shape] = metrics(pred, y, groups)
        models[shape] = model

    for name, by_group in results.items():
        log(f"{name}: " + ", ".join(f"{g} rmse {m['rmse']:.4f} r2 {m['r2']:.3f}" for g, m in by_group.items()))

    summary = {"rows": int(len(x)), "train": int(train.sum()), "validation": int(val.sum()), "test": int(test.sum()),
               "games": int(len(np.unique(seeds_of(k)))), "bytes": int(x.nbytes), "device": str(device),
               "gpu": torch.cuda.get_device_name(0) if device.type == "cuda" else "", "results": results,
               "training": timings, "total_seconds": time.time() - started}
    if args.export:
        model = models[args.export]
        slot_width, head_width = (int(v) for v in args.export.split("-")[1].split("x"))
        numbers = export(model, slot_width, head_width, out / "valueNetWeights.ts")
        probe = np.flatnonzero(test)[:16]
        model.eval()
        with torch.no_grad():
            at = torch.from_numpy(probe).to(device)
            expect = model(tensors[0][at].float(), tensors[1][at], tensors[2][at]).cpu().numpy()
        summary["export"] = {"shape": args.export, "numbers": int(numbers)}
        (out / "probe.json").write_text(json.dumps({"x": x[probe].tolist(), "f": f[probe].tolist(), "base": base[probe].tolist(), "expect": expect.tolist()}))
        log(f"exported {args.export}: {numbers} numbers")
    (out / "summary.json").write_text(json.dumps(summary, indent=2))
    (out / "report.txt").write_text("\n".join(report_lines) + "\n")


if __name__ == "__main__":
    main()
