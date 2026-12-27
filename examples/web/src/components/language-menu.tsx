import { LanguagesIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useLanguagePacks } from "@/hooks/voice-text"
import { languageName } from "@/lib/speech/packs"

export interface LanguageMenuProps {
  onPick: (language: string) => void
}

/** For when a voice message was heard as another language */
export function LanguageMenu({ onPick }: LanguageMenuProps) {
  const { own = [] } = useLanguagePacks()
  if (own.length === 0) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Wrong language"
          title="Wrong language"
          className="shrink-0 text-muted-foreground [&_svg]:size-4"
        >
          <LanguagesIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Make the text again in</DropdownMenuLabel>
        {own.flatMap(({ languages }) =>
          languages.map((language) => (
            <DropdownMenuItem key={language} onSelect={() => onPick(language)}>
              {languageName(language)}
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
