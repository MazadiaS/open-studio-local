import { CircleAlertIcon } from "lucide-react"

/**
 * Local edition: a notice on features whose model is not installed on this
 * PC. The form still works as a preview; Generate explains what is missing.
 */
export function NotInstalled({ feature, needs }: { feature: string; needs: string }) {
  return (
    <div
      role="note"
      className="mx-4 mt-2 flex shrink-0 items-start gap-2.5 rounded-xl border border-border bg-secondary px-3.5 py-2.5 text-[13px]/5 text-muted-foreground"
    >
      <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-primary" />
      <p>
        <span className="font-semibold text-foreground">{feature} is not available on this PC yet.</span>{" "}
        It needs {needs}. See MODELS.md in ~/open-studio-local for what to install.
      </p>
    </div>
  )
}
