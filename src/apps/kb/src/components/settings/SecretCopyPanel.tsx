import { Button } from '@repo/ui'
import { Copy } from 'lucide-react'
import { toast } from 'sonner'

type SecretCopyPanelProps = {
  label: string
  secret: string
  copiedLabel: string
}

export const SecretCopyPanel = ({ label, secret, copiedLabel }: SecretCopyPanelProps) => (
  <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-background)] p-3">
    <div className="text-xs font-medium uppercase text-[var(--color-muted-foreground)]">{label}</div>
    <div className="mt-2 flex items-center gap-2">
      <code className="min-w-0 flex-1 truncate rounded-[var(--radius-md)] bg-[var(--color-muted)] px-2 py-1 text-xs">{secret}</code>
      <Button
        type="button"
        size="icon"
        variant="outline"
        aria-label={`Copy ${label.toLowerCase()}`}
        onClick={() => {
          void navigator.clipboard.writeText(secret)
          toast.success(copiedLabel)
        }}
      >
        <Copy className="h-4 w-4" />
      </Button>
    </div>
  </div>
)
