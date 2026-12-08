import type { ComponentProps } from "react";

export function Textarea(props: Omit<ComponentProps<"textarea">, "className">) {
  return (
    <textarea
      {...props}
      data-slot="textarea"
      className="min-h-32 w-full resize-y rounded-sm border border-[#c2cddc] bg-[#f7faff] p-3 text-base outline-none placeholder:text-slate-500 focus-visible:border-[#3b76c4] focus-visible:ring-2 focus-visible:ring-[#3b76c4]/30 aria-invalid:border-red-700"
    />
  );
}
