import { Navigate, useLocation } from "react-router-dom";
import { isAdminUser, isAuthenticated } from "./api";

export const AdminRoute = ({ children }: { children: React.ReactNode }) => {
  const location = useLocation();
  if (!isAuthenticated()) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  if (!isAdminUser()) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
};
