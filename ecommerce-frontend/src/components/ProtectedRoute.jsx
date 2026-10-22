import { useEffect, useState } from "react";
import axios from "axios";
import { Navigate, useLocation } from "react-router-dom";
import { roleCanAccess, roleHome } from "../utils/roleAccess";

const getStoredUser = () => {
  const savedUser = localStorage.getItem("user");

  if (!savedUser) return null;

  try {
    return JSON.parse(savedUser);
  } catch {
    localStorage.removeItem("user");
    return null;
  }
};

function ProtectedRoute({ children, roles }) {
  const location = useLocation();
  const token = localStorage.getItem("token");
  const user = getStoredUser();
  const [authState, setAuthState] = useState(token ? "checking" : "missing");
  const [verifiedUser, setVerifiedUser] = useState(user);

  useEffect(() => {
    let ignore = false;

    if (!token) {
      return undefined;
    }

    axios
      .get("/me")
      .then((response) => {
        if (ignore) return;

        localStorage.setItem("user", JSON.stringify(response.data));
        setVerifiedUser(response.data);
        setAuthState("valid");
      })
      .catch((error) => {
        if (ignore) return;

        if (error.response?.status === 401) {
          localStorage.removeItem("token");
          localStorage.removeItem("user");
          delete axios.defaults.headers.common["Authorization"];
          window.dispatchEvent(new Event("userChanged"));
          setVerifiedUser(null);
          setAuthState("missing");
          return;
        }

        setVerifiedUser(null);
        setAuthState("unavailable");
      });

    return () => {
      ignore = true;
    };
  }, [token]);

  // Not logged in
  if (!token || authState === "missing" || authState === "unavailable") {
    return <Navigate to="/login" state={{ redirectTo: `${location.pathname}${location.search}` }} replace />;
  }

  if (authState === "checking") {
    return null;
  }

  if (!roleCanAccess(verifiedUser?.role, roles)) {
    return <Navigate to={roleHome(verifiedUser?.role)} replace />;
  }

  return children;
}

export default ProtectedRoute;
