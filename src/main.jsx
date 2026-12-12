import React from "react";
import { createRoot } from "react-dom/client";

function App() {
  return <main><h1>Haulcast</h1><p>Truck route planner</p></main>;
}

createRoot(document.getElementById("root")).render(<App />);
