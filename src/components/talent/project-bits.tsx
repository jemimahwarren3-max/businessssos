import { TALENT_CATEGORIES } from "@/lib/talent-categories";

export function CategorySelect({
  value,
  onChange,
  emptyLabel,
  id,
}: {
  value: string;
  onChange: (value: string) => void;
  emptyLabel: string;
  id?: string;
}) {
  return (
    <select
      id={id}
      aria-label="Category"
      className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">{emptyLabel}</option>
      {TALENT_CATEGORIES.map((main) => (
        <optgroup key={main.slug} label={main.name}>
          <option value={main.slug}>{main.name} (general)</option>
          {main.subcategories.map((child) => (
            <option key={child.slug} value={child.slug}>
              {child.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
