import { Component } from "react"

export interface ErrorBoundaryProps {
  children: React.ReactNode
  fallback: (error: unknown) => React.ReactNode
}

// Replaces only the part of the tree that threw while rendering
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  { error?: unknown }
> {
  state: { error?: unknown } = {}

  static getDerivedStateFromError(error: unknown) {
    return { error }
  }

  render() {
    if (this.state.error === undefined) return this.props.children
    return this.props.fallback(this.state.error)
  }
}
