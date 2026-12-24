import { Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { RequireAdmin, RequireAuth } from "./components/RequireAuth";
import { Dashboard } from "./pages/Dashboard";
import { Login } from "./pages/Login";
import { TicketDetail } from "./pages/TicketDetail";
import { Agents } from "./pages/Agents";
import { ChangePassword } from "./pages/ChangePassword";
import { Users } from "./pages/Users";
import { SubmitTicket } from "./pages/SubmitTicket";

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/submit" element={<SubmitTicket />} />

      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="/tickets/:id" element={<TicketDetail />} />
        <Route path="/change-password" element={<ChangePassword />} />
        <Route
          path="/agents"
          element={
            <RequireAdmin>
              <Agents />
            </RequireAdmin>
          }
        />
        <Route
          path="/users"
          element={
            <RequireAdmin>
              <Users />
            </RequireAdmin>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
