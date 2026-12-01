import { cx } from "../componentWarehouse/HudKit";

export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="Blood Bowl Sevens"
      className={cx("mn-wordmark", className)}
    >
      <span aria-hidden="true">
        B<i>7</i>OOD BOW<i>7</i>
      </span>
    </span>
  );
}
