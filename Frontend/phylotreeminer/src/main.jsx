import React from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider, Link } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Button, Result } from "antd";
import "./focoVisivel.css";
import App from "./App.jsx";
import ProjectPage from "./pages/projectsPage.jsx";
import PipelineConfigurator from "./components/configures/pipelineConfigurator.jsx";
import SystemPerformanceMonitor from "./components/displayData/systemPerformancerMonitor.jsx";
import HomePage from "./pages/homePage.jsx";
import AnalysisPage from "./pages/AnalysisPage.jsx";
import ProvenancePage from "./pages/ProvenancePage.jsx";
import DocumentationHome from "./pages/DocumentationHome.jsx";
import SystemHealth from "./components/displayData/SystemHealth.jsx";
import { UserProvider } from "./contexts/UserContext.jsx";

const NotFoundPage = () => (
  <Result
    status="404"
    title="404"
    subTitle="Sorry, the page you visited has not been implemented yet or does not exist."
    extra={
      <Button type="primary">
        <Link to="/">Back to Homepage</Link>
      </Button>
    }
  />
);

const router = createBrowserRouter([
  {
    path: "/",
    element: <HomePage />,
    errorElement: NotFoundPage(),
  },
  {
    element: <App />,
    errorElement: NotFoundPage(),
    children: [
      {
        path: "projects",
        element: <ProjectPage />,
      },
      {
        path: "workflow",
        element: <PipelineConfigurator />,
      },
      {
        path: "analysis",
        element: <AnalysisPage />,
      },
      {
        path: "provenance",
        element: <ProvenancePage />,
      },
      {
        path: "doc",
        element: <DocumentationHome />,
      },
      {
        path: "systemHealth",
        element: <SystemHealth />,
      },
    ],
  },
]);

// Estado de servidor (Arq-C/M5): cache e refetch de `useQuery` compartilhados
// pela árvore inteira, em vez de cada componente reimplementar seu próprio
// par fetch+useState (era daí que vinha boa parte dos 62 `useEffect` manuais).
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
    },
  },
});

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <UserProvider>
        <RouterProvider router={router} />
      </UserProvider>
    </QueryClientProvider>
  </React.StrictMode>,
);
