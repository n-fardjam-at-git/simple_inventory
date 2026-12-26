"use client";

export function TitleChecks({
  titles,
  value,
  onChange,
  name,
}: {
  titles: { id: string; name: string; description?: string }[];
  value: string[];
  onChange: (ids: string[]) => void;
  name?: string;
}) {
  function toggle(id: string, on: boolean) {
    onChange(on ? [...value, id] : value.filter((item) => item !== id));
  }

  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1" role="group" aria-label="Titles">
      {titles.map((title) => {
        const on = value.includes(title.id);
        return (
          <label
            key={title.id}
            className="flex items-center gap-1.5 whitespace-nowrap text-sm"
            title={title.description?.trim() || undefined}
          >
            <input
              type="checkbox"
              name={name}
              value={title.id}
              checked={on}
              onChange={(e) => toggle(title.id, e.target.checked)}
            />
            {title.name}
          </label>
        );
      })}
    </div>
  );
}
