import { useEffect } from "react";
import { useNavigate } from "react-router";
import WebPage from "./pages/webPage";
import { useWebAuthStore } from "./features/webapp/auth/store/web_auth.store";

function App() {
  const { initApp } = useWebAuthStore();
  const navigate = useNavigate();

  useEffect(() => {
    initApp(navigate);
  }, [initApp, navigate]);
  return <WebPage />;
}

export default App;
