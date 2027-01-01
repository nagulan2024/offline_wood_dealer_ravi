import { Component, type ReactNode } from 'react'

/** Shows a message instead of a blank screen when a page fails. Inside the layout, the menu keeps working. */
export class ErrorBoundary extends Component<{ children: ReactNode; /** Going to another page clears the error. */ at?: string }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  componentDidUpdate(prev: { at?: string }) {
    if (this.state.error && prev.at !== this.props.at) this.setState({ error: null })
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="card p-8 my-10 mx-auto max-w-md text-center">
        <h1 className="text-xl font-bold text-slate-900">This page could not be shown</h1>
        <p className="text-sm text-slate-500 mt-2">Your saved entries are safe. Reload the page, or open another page from the menu.</p>
        <p className="text-xs text-slate-400 mt-3 break-words">{this.state.error.message}</p>
        <button className="btn-primary mt-5" onClick={() => location.reload()}>
          Reload
        </button>
      </div>
    )
  }
}
