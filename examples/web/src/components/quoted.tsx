/** A name from the interface, a button or a tab, in a line of text about it */
export function Quoted({ children }: { children: React.ReactNode }) {
  return <span className="font-medium text-foreground">{children}</span>
}
