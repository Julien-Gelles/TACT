import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import { Layout } from "./Layout";
import { ProtectedRoute } from "./ProtectedRoute";
import { AdminRoute } from "./AdminRoute";
import { Login } from "./pages/Login";
import { Activities } from "./pages/Activities";
import { ActivityRequest } from "./pages/ActivityRequest";
import { Ranking } from "./pages/Ranking";
import { Availability } from "./pages/Availability";
import { Admin } from "./pages/Admin";

export const App = () => {
  return (
    <BrowserRouter>
      <Toaster
        position="bottom-right"
        toastOptions={{
          duration: 3500,
          style: {
            background: "#2a2a2a",
            color: "rgba(255, 255, 255, 0.92)",
            border: "1px solid #444",
          },
          success: {
            iconTheme: { primary: "#535bf2", secondary: "#fff" },
          },
          error: {
            iconTheme: { primary: "#e57373", secondary: "#fff" },
          },
        }}
      />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <Layout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Activities />} />
          <Route path="activites/demande" element={<ActivityRequest />} />
          <Route path="classement" element={<Ranking />} />
          <Route path="dispos" element={<Availability />} />
          <Route
            path="admin"
            element={
              <AdminRoute>
                <Admin />
              </AdminRoute>
            }
          />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
};
