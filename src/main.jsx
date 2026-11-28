import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Dashboard from "./Dashboard.jsx";
import FoundPage from "./FoundPage.jsx";
import "./style.css";

createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    {/* The home route manages QR tags; each /t/:id route is the public scan page. */}
    <Routes>
      <Route path="/" element={<Dashboard />} />
      <Route path="/t/:id" element={<FoundPage />} />
    </Routes>
  </BrowserRouter>,
);
