import { Component } from "react";
import { Link } from "react-router-dom";
import { AlternativeMediaNote, ErrorMaintenanceNote } from "./ApiError.jsx";
import "./ApiError.css";

export default class PageErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    console.error("Page rendering failed:", error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;

    const { page, category } = this.props;
    return (
      <main className="page-error">
        <section className="api-error" role="alert">
          <span className="api-error-mark" aria-hidden="true">!</span>
          <div className="api-error-content">
            <h2>This page couldn’t be displayed</h2>
            <p><strong>Where:</strong> {page}.</p>
            <p>An unexpected display error occurred. Its cause could not be identified.</p>
            <AlternativeMediaNote category={category} fallback />
            <ErrorMaintenanceNote />
            <Link className="api-error-retry api-error-link" to="/">
              Back to Home
            </Link>
          </div>
        </section>
      </main>
    );
  }
}
