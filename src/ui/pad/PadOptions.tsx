import { HudButton } from "../components/componentWarehouse/HudKit";
import { nameOf, pickOption } from "./fields";
import { PadDialog } from "./PadDialog";

const groupOf = (option: HTMLOptionElement) =>
  option.parentElement instanceof HTMLOptGroupElement ? option.parentElement.label : "";

export function PadOptions({ select, onClose }: { select: HTMLSelectElement; onClose: () => void }) {
  const options = [...select.options].filter((option) => !option.hidden);
  return (
    <PadDialog
      name={nameOf(select)}
      testId="pad-options"
      className="pad-options hud-scroll"
      start="[aria-pressed=true]"
      onClose={onClose}
    >
      {options.map((option, index) => {
        const group = groupOf(option);
        const previous = options[index - 1];
        const opens = group !== "" && (!previous || groupOf(previous) !== group);
        return (
          <div key={option.index}>
            {opens && <p className="pad-dialog-name">{group}</p>}
            <HudButton
              block
              className="!normal-case"
              variant={option.selected ? "selected" : "secondary"}
              aria-pressed={option.selected}
              disabled={option.disabled}
              onClick={() => {
                onClose();
                pickOption(select, option.index);
              }}
            >
              {option.label}
            </HudButton>
          </div>
        );
      })}
    </PadDialog>
  );
}
