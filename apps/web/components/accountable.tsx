import { Icon } from "@/components/icon";

const MEANS = "Accountable: this person owns the hackathon. They saved the team, and it shows as theirs on the board.";

/** The star for the one accountable person on a hackathon. Hover or focus shows what it means. */
export function Accountable() {
  return (
    <span tabIndex={0} title={MEANS} className="grid size-5 shrink-0 cursor-help place-items-center rounded-[6px] bg-bg-inverse text-brand-volt">
      <Icon name="star-fill" size={12} label={MEANS} />
    </span>
  );
}
