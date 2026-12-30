export const PITCH_SCENE = `(() => {
  const { host, teams } = window.__rustMatch;
  const player = id => {
    const [x, y, tileX, tileY, visible, swinging, benched] = host.playerPose(id);
    return { x, y, tileX, tileY, visible, swinging, benched };
  };
  const paused = () => host.pitchSpeed() === 0;
  const risingEdge = (read, notify) => {
    let last = read();
    let frame;
    const tick = () => {
      if (window.__rustMatch?.host !== host) return;
      const next = read();
      if (next && !last) notify();
      last = next;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  };
  return {
    teams, player, paused,
    onResume: f => risingEdge(() => !paused(), f),
    onPause: f => risingEdge(paused, f),
    onSwing: (id, f) => risingEdge(() => player(id).swinging, f),
    ball: () => {
      const [x, y, altitude] = host.ballPose();
      return x === undefined ? null : { x, y, altitude };
    },
    square: (column, row) => {
      const [x, y] = host.constructor.worldSquare(column, row);
      return { x, y };
    },
    marker: () => {
      const [x, y] = host.padSquare();
      return { x, y };
    },
  };
})()`;
