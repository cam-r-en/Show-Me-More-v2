import { useEffect } from "react";
import { Routes, Route, useLocation } from "react-router-dom";

import '@fontsource/righteous';
import '@fontsource/lilita-one';
import '@fontsource/roboto/400.css'; // Regular
import '@fontsource/roboto/700.css'; // Bold
import '@fontsource/silkscreen/400.css'; //Standard
import '@fontsource/silkscreen/700.css'; //Bold

import Home from "./Pages/Home.jsx";
import Form from "./Pages/Form.jsx";
import Results from "./Pages/Results.jsx";
import PatchNotes from "./Pages/PatchNotes.jsx";
import PageErrorBoundary from "./Components/PageErrorBoundary.jsx";

function ScrollToTop() {
  const { key } = useLocation();

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [key]);

  return null;
}

function App() {
  const location = useLocation();
  const pageNames = {
    "/": "Home page",
    "/form": "Search form",
    "/results": "Results page",
    "/patch-notes": "Patch Notes page",
  };
  return (
    <PageErrorBoundary
      key={location.key}
      page={pageNames[location.pathname] || "Current page"}
      category={location.state?.category}
    >
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/form" element={<Form />} />
        <Route path="/results" element={<Results />} />
        <Route path="/patch-notes" element={<PatchNotes />} />
      </Routes>
    </PageErrorBoundary>
  );
}

export default App;
