import { Component } from "react";

export default class ErrorBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="container-xl py-5" role="alert">
        <h1>This page could not load</h1>
        <p>Reload to try again.</p>
        <button className="btn btn-primary-blue" type="button" onClick={() => window.location.reload()}>Reload page</button>
      </main>
    );
  }
}
