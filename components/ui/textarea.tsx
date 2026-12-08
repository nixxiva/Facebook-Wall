import type { ComponentProps } from "react";

export function Textarea(props: Omit<ComponentProps<"textarea">, "className">) {
  return (
    <textarea
      {...props}
      data-slot="textarea"
      className="block min-h-20 w-full resize-y bg-white px-3 py-2 text-base outline-none placeholder:text-slate-500 aria-invalid:ring-2 aria-invalid:ring-inset aria-invalid:ring-red-700"
    />
  );
}
