import { AccountName } from "@/components/account-name"
import { TypingDots } from "@/components/typing-dots"

/** Who is typing, empty while nobody is */
export function TypingLine({ ids }: { ids: string[] /* Account ids */ }) {
  return (
    <p aria-live="polite" className="flex min-w-0 flex-1 items-center gap-1.5">
      {ids.length > 0 && (
        <>
          <TypingDots />
          <span className="min-w-0 truncate">
            <Names ids={ids} />
          </span>
        </>
      )}
    </p>
  )
}

const Name = ({ id }: { id: string }) => (
  <span className="font-medium text-foreground">
    <AccountName id={id} />
  </span>
)

function Names({ ids }: { ids: string[] }) {
  if (ids.length > 2) return <>{ids.length} people are typing</>
  if (ids.length === 2) {
    return (
      <>
        <Name id={ids[0]} /> and <Name id={ids[1]} /> are typing
      </>
    )
  }
  return (
    <>
      <Name id={ids[0]} /> is typing
    </>
  )
}
