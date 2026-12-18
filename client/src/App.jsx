import OwnerPortal from "./pages/Owner/OwnerPortal.jsx";

import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";

import ShopPage from "./pages/Customer/ShopPage";
import UploadPage from "./pages/Customer/UploadPage";
import AdminPortal from "./pages/Admin/AdminPortal";
import TrackingPage from "./pages/Customer/TrackingPage";

function App() {
  return (
    <BrowserRouter>
      <Routes>
  <Route path="/owner/login" element={<OwnerPortal />} />
  <Route path="/owner/dashboard" element={<OwnerPortal />} />
  <Route path="/admin/login" element={<AdminPortal />} />
  <Route path="/admin/dashboard" element={<AdminPortal />} />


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
        <Route path="/track/:token" element={<TrackingPage />} />

      </Routes>
    </BrowserRouter>
  );
}

export default App;
