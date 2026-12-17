
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";

import ShopPage from "./pages/Customer/ShopPage";
import UploadPage from "./pages/Customer/UploadPage";

function App() {
  return (
    <BrowserRouter>
      <Routes>

        <Route
          path="/"
          element={
            <Navigate to="/shop/abc-xerox" replace />
          }
        />

        <Route
          path="/shop/:slug"
          element={<ShopPage />}
        />

        <Route
          path="/shop/:slug/upload"
          element={<UploadPage />}
        />

      </Routes>
    </BrowserRouter>
  );
}

export default App;
