import { memo } from "react"
import type { Element, ElementContent, Root } from "hast"
import ReactMarkdown from "react-markdown"
import type { Components } from "react-markdown"
import remarkBreaks from "remark-breaks"
import remarkGfm from "remark-gfm"

import { Emoji, EmojiText } from "@/components/emoji"
import { EMOJI_PATTERN } from "@/lib/emoji-pattern"

function rehypeEmoji() {
  return (tree: Root) => splitEmoji(tree)
}

function splitEmoji(node: Root | Element) {
  const children: ElementContent[] = []
  for (const child of node.children) {
    if (child.type === "element") splitEmoji(child)
    if (child.type !== "text") {
      children.push(child as ElementContent)
      continue
    }

    const parts = child.value.split(EMOJI_PATTERN)
    for (let i = 0; i < parts.length; i++) {
      if (i % 2 === 0) {
        children.push({ type: "text", value: parts[i] })
        continue
      }
      children.push({
        type: "element",
        tagName: "img",
        properties: { alt: parts[i], dataEmoji: true },
        children: [],
      })
    }
  }
  node.children = children
}

const remarkPlugins = [remarkGfm, remarkBreaks]
const rehypePlugins = [rehypeEmoji]

const components: Components = {
  a: ({ children, href, ...props }) => {
    if (!href) return <>{children}</>
    return (
      <a {...props} href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    )
  },

  img: ({ src, alt, node }) => {
    if (alt && node?.properties.dataEmoji) return <Emoji emoji={alt} />
    if (src) return <img src={src} alt={alt} />
    if (alt) return <span>{alt}</span>
    return null
  },
}

const MARKDOWN_PATTERN =
  /[\n`*_~[\]<>#|\\&]|^\s*(?:[-+]|\d+\.)\s|https?:\/\/|www\./i

export interface MarkdownProps {
  children: string
  /** Overrides the default components, keep it stable across renders */
  components?: Components
}

export const Markdown = memo(function Markdown({
  children,
  components: overrides,
}: MarkdownProps) {
  if (!MARKDOWN_PATTERN.test(children)) return <EmojiText text={children} />

  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={remarkPlugins}
        rehypePlugins={rehypePlugins}
        components={overrides ? { ...components, ...overrides } : components}
      >
        {children}
      </ReactMarkdown>
    </div>
  )
})
