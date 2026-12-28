import { LanguagesIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useLanguagePacks } from "@/hooks/voice-text"
import { languageName, packOf } from "@/lib/speech/packs"

const CHANGE = "Change the language"

export interface LanguageMenuProps {
  /** That it was heard in, when that is known */
  language?: string
  onPick: (language: string) => void
}

/** The language of the text, which can be made again in another one */
export function LanguageMenu({ language, onPick }: LanguageMenuProps) {
  const { own = [] } = useLanguagePacks()
  // The sender wrote it, so it can be anything
  const name = language && packOf(language) && languageName(language)
  if (own.length === 0) {
    if (!name) return null
    return <span className="text-xs text-muted-foreground">{name}</span>
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size={name ? "xs" : "icon-xs"}
          aria-label={name ? `${name}, change the language` : CHANGE}
          title={CHANGE}
          className="shrink-0 text-muted-foreground [&_svg]:size-4"
        >
          <LanguagesIcon />
          {name}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Make the text again in</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={language}>
          {own.flatMap(({ languages }) =>
            languages.map((code) => (
              <DropdownMenuRadioItem
                key={code}
                value={code}
                onSelect={() => onPick(code)}
              >
                {languageName(code)}
              </DropdownMenuRadioItem>
            ))
          )}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
