import { TextInput } from "ardia/widgets";
export function Button(props: { label: string; onClick: () => void | Promise<void>; primary?: boolean; disabled?: boolean }) {
  const cls = props.disabled ? "bg-surface text-muted" : props.primary ? "bg-accent text-background cursor-pointer" : "bg-surface-hover text-foreground cursor-pointer";
  return <div class={`px-3 py-2 rounded-lg text-xs ${cls}`} onClick={() => { if (!props.disabled) void props.onClick(); }}>{props.label}</div>;
}
export function Field(props: { label: string; value: string; placeholder?: string; onChange: (value: string) => void; }) {
  return <div class="flex flex-col gap-1"><div class="text-xs text-muted">{props.label}</div><TextInput value={props.value} placeholder={props.placeholder || ""} onChange={props.onChange} /></div>;
}
