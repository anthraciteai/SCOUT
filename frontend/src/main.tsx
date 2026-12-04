import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { SelectionProvider } from "./selection";
import { ToastProvider } from "./toast";
import { AuthProvider } from "./auth";
import { routerBasename } from "./lib/basePath";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter basename={routerBasename() || undefined}>
      <ToastProvider>
        <AuthProvider>
          <SelectionProvider>
            <App />
          </SelectionProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  </React.StrictMode>
);
