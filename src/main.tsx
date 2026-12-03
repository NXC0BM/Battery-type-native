import { configureNativeApi, labStage } from "./modules/batteryApi";
import ReactDOM from "react-dom/client";
import { Provider } from "react-redux";
import { store } from "./modules/store";
import "bootstrap/dist/css/bootstrap.min.css";
import App from "./App";
document.documentElement.dataset.batteryTypeStage = String(labStage);
configureNativeApi().then(() => ReactDOM.createRoot(document.getElementById("root")!).render(
  <Provider store={store}>
    <App />
  </Provider>,
)).catch(error => { document.getElementById("root")!.textContent = String(error); });
