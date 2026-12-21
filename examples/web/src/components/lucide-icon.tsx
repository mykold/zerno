import { HashIcon, Icon, type IconNode, type LucideProps } from "lucide-react"
import nodes from "lucide-static/icon-nodes.json"

const NODES = new Map<string, IconNode>(
  Object.entries(nodes).map(([name, node]) => [
    name,
    node.map(([tag, attrs], i) => [tag, { ...attrs, key: String(i) }]),
  ])
)

export interface LucideIconProps extends LucideProps {
  name: string
}

/** Any lucide icon by its name, `#` for a name that this build does not know */
export default function LucideIcon({ name, ...props }: LucideIconProps) {
  const node = NODES.get(name)
  if (!node) return <HashIcon {...props} />
  return <Icon iconNode={node} {...props} />
}
