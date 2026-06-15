import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Navigate, RouterProvider, createBrowserRouter } from "react-router-dom";
import App from "./App";
import ProjectsPage from "./pages/ProjectsPage";
import ProjectSessionsPage from "./pages/ProjectSessionsPage";
import SessionPage from "./pages/SessionPage";
import LedgerPage from "./pages/LedgerPage";
import PrAutopsyPage from "./pages/PrAutopsyPage";
import "./index.css";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false } },
});

const router = createBrowserRouter([
  {
    path: "/",
    element: <App />,
    children: [
      { index: true, element: <LedgerPage /> },
      { path: "projects", element: <ProjectsPage /> },
      { path: "ledger", element: <Navigate to="/" replace /> },
      { path: "pr/:projectId/:prNumber", element: <PrAutopsyPage /> },
      { path: "project/:projectId", element: <ProjectSessionsPage /> },
      { path: "session/:projectId/:sessionId", element: <SessionPage /> },
    ],
  },
]);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </React.StrictMode>,
);
