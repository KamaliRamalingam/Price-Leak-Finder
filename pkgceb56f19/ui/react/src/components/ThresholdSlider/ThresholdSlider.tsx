import { Slider as SliderPrimitive } from 'radix-ui';

interface ThresholdSliderProps {
  /** Threshold in percent (0-10). */
  value: number;
  /** Fires while dragging (update the label). */
  onChange: (percent: number) => void;
  /** Fires when the user lets go (re-run the analysis). */
  onCommit: (percent: number) => void;
  disabled?: boolean;
  /** Tick labels under the track, in percent. */
  ticks?: number[];
}

/** 0-10% slider for the "possible leak" threshold, in 0.5% steps. */
export default function ThresholdSlider({
  value,
  onChange,
  onCommit,
  disabled,
  ticks = [0, 2, 4, 6, 8, 10],
}: ThresholdSliderProps) {
  return (
    <div className="flex w-full flex-col gap-1">
      <SliderPrimitive.Root
        className="relative flex h-5 w-full touch-none select-none items-center data-[disabled]:opacity-50"
        min={0}
        max={10}
        step={0.5}
        value={[value]}
        disabled={disabled}
        onValueChange={(v) => onChange(v[0])}
        onValueCommit={(v) => onCommit(v[0])}
        aria-label="Gap threshold in percent"
      >
        <SliderPrimitive.Track className="relative h-1.5 grow overflow-hidden rounded-full bg-[var(--plf-track)]">
          <SliderPrimitive.Range className="absolute h-full bg-[var(--plf-primary)]" />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb className="block size-4 cursor-grab rounded-full border-2 border-[var(--plf-primary)] bg-[var(--plf-card)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--plf-primary)] active:cursor-grabbing" />
      </SliderPrimitive.Root>
      {ticks.length > 0 && (
        <div
          className="flex justify-between text-c3-regular-label-l3 text-[var(--c3-style-basic-fg-secondary)]"
          aria-hidden
        >
          {ticks.map((t) => (
            <span key={t}>{t}%</span>
          ))}
        </div>
      )}
    </div>
  );
}
