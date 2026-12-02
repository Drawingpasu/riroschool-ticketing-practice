import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, createHashRouter, RouterProvider } from "react-router";
import { routes } from "./routes";
import "./styles.css";

// 내려받은 html 파일(file://)로 열 때는 주소 # 뒤로 페이지를 나눈다.
const router = (location.protocol === "file:" ? createHashRouter : createBrowserRouter)(routes);
// The BAZE preview reads the app's pages from here. Keep this line; add pages in routes.tsx.
(window as any).__baze = { ...(window as any).__baze, routes: router.routes };

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
