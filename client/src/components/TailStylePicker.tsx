import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  TAIL_STYLES,
  TAIL_STYLE_OTHER,
  tailStyleChoice,
} from "@shared/tailStyles";

/**
 * Tail style on a style card: a drop-down of the salon's usual cuts, with
 * "Other" for anything else (fix desk 0153). The rule is in
 * shared/tailStyles.ts.
 */
export function TailStylePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const fromValue = tailStyleChoice(value);
  // "Other" picked with nothing typed yet has no value to read it back from.
  const [otherPicked, setOtherPicked] = useState(false);
  const choice = fromValue || (otherPicked ? TAIL_STYLE_OTHER : "");

  return (
    <div className="space-y-1">
      <Label className="text-xs" htmlFor="tail-style-choice">
        Tail Style
      </Label>
      <Select
        value={choice || "__none__"}
        onValueChange={next => {
          setOtherPicked(next === TAIL_STYLE_OTHER);
          if (next === "__none__") onChange("");
          else if (next === TAIL_STYLE_OTHER)
            onChange(fromValue === TAIL_STYLE_OTHER ? value : "");
          else onChange(next);
        }}
      >
        <SelectTrigger id="tail-style-choice" className="h-8 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__none__" className="text-xs">
            Not set
          </SelectItem>
          {TAIL_STYLES.map(style => (
            <SelectItem key={style} value={style} className="text-xs">
              {style}
            </SelectItem>
          ))}
          <SelectItem value={TAIL_STYLE_OTHER} className="text-xs">
            Other…
          </SelectItem>
        </SelectContent>
      </Select>
      {choice === TAIL_STYLE_OTHER && (
        <Input
          aria-label="Other tail style"
          className="h-8 text-xs"
          placeholder="e.g. Pom-pom"
          value={value}
          onChange={e => onChange(e.target.value)}
        />
      )}
    </div>
  );
}
