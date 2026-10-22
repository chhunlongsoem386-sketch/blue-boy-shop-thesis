import { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import { confirmToast } from "../utils/notify";
import langData from "../lang";
import { playError, playSuccess } from "../utils/sounds";
import AdminProductMoreMenu from "../components/AdminProductMoreMenu";
import "../admin-products-cleanup.css";
import "./admin-users-cleanup.css";
import UserAvatar from "../components/UserAvatar";
import { readStoredUser } from "../utils/profilePhoto";

const getUserInitials = (name) => {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (parts.length === 0) return "?";

  return parts
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
};

export default function AdminUsers({ lang }) {
  const t = langData[lang] || langData.EN;
  const stateText = t.adminUserState;
  const pendingChanges = useRef(new Set());
  const [pendingIds, setPendingIds] = useState([]);
  const [users, setUsers] = useState([]);
  const [, setStats] = useState({
    total_users: 0,
    total_admins: 0,
    total_normal_users: 0,
  });

  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "staff",
  });

  const [editForm, setEditForm] = useState({
    id: null,
    name: "",
    email: "",
  });

  const [passwordForm, setPasswordForm] = useState({
    id: null,
    password: "",
    confirmPassword: "",
  });

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [showCreateUser, setShowCreateUser] = useState(false);

  const [openMenu, setOpenMenu] = useState(null);

  const usersPerPage = 5;
  const currentUser = JSON.parse(localStorage.getItem("user"));

  useEffect(() => {
    const updatePhoto = () => {
      const updatedUser = readStoredUser();
      if (!updatedUser) return;
      setUsers((current) => current.map((user) => user.id === updatedUser.id
        ? { ...user, profile_photo: updatedUser.profile_photo, profile_photo_url: updatedUser.profile_photo_url }
        : user));
    };
    window.addEventListener("userChanged", updatePhoto);
    return () => window.removeEventListener("userChanged", updatePhoto);
  }, []);


  useEffect(() => {
    // Preserve the existing pagination reset when either filter changes.
    setCurrentPage(1);
  }, [search, roleFilter, statusFilter]);

  useEffect(() => {
    if (message) {
      playSuccess();
      toast.success(message);
      const timer = setTimeout(() => {
        setMessage("");
      }, 3000);

      return () => clearTimeout(timer);
    }
  }, [message]);

  useEffect(() => {
    if (error) {
      playError();
      toast.error(error);
      const timer = setTimeout(() => {
        setError("");
      }, 4000);

      return () => clearTimeout(timer);
    }
  }, [error]);

  const adminCount = useMemo(() => {
    return users.filter(
        (u) => u.role?.toLowerCase() === "admin"
    ).length;
  }, [users]);

  const activeAdminCount = users.filter(u => u.role === "admin" && u.is_active === true).length;

  const managementUserCount = useMemo(() => {
    return users.filter(
        (u) => ["admin", "staff"].includes(u.role?.toLowerCase())
    ).length;
  }, [users]);

  const staffCount = useMemo(() => {
    return users.filter(
        (u) => u.role?.toLowerCase() === "staff"
    ).length;
    }, [users]);

  const managementUsers = useMemo(() => {
    return users.filter((u) => ["admin", "staff"].includes(u.role?.toLowerCase()));
  }, [users]);

  const filteredUsers = useMemo(() => {
    return managementUsers.filter((u) => {
      const matchSearch =
        u.name.toLowerCase().includes(search.toLowerCase()) ||
        u.email.toLowerCase().includes(search.toLowerCase());

      const matchRole =
        roleFilter === "all"
            ? true
            : u.role?.toLowerCase() === roleFilter.toLowerCase();

      const matchStatus = statusFilter === "all" || (statusFilter === "active" ? u.is_active === true : u.is_active === false);
      return matchSearch && matchRole && matchStatus;
    });
  }, [managementUsers, search, roleFilter, statusFilter]);

  const indexOfLastUser = currentPage * usersPerPage;
  const indexOfFirstUser = indexOfLastUser - usersPerPage;
  const currentUsers = filteredUsers.slice(indexOfFirstUser, indexOfLastUser);
  const totalPages = Math.ceil(filteredUsers.length / usersPerPage);

  const fetchUsers = async () => {
    try {
      setError("");
      const res = await axios.get("/users");
      setUsers(res.data);
    } catch (err) {
      console.error(t.failedToLoadUsersLog, err);
      setError(t.failedToLoadUsers);
    }
  };

  const fetchStats = async () => {
    try {
      const res = await axios.get("/users-stats");
      setStats(res.data);
    } catch (err) {
      console.error(t.failedToLoadStatsLog, err);
    }
  };

  useEffect(() => {
    // Keep the existing mount-only requests; presentation changes must not refetch on language changes.
    fetchUsers();
    fetchStats();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshAll = () => {
    fetchUsers();
    fetchStats();
  };

  const handleChange = (e) => {
    setForm({
      ...form,
      [e.target.name]: e.target.value,
    });
  };

  const handleEditChange = (e) => {
    setEditForm({
      ...editForm,
      [e.target.name]: e.target.value,
    });
  };

  const handlePasswordChange = (e) => {
    setPasswordForm({
      ...passwordForm,
      [e.target.name]: e.target.value,
    });
  };

  const createUser = async (e) => {
    e.preventDefault();
    setMessage("");
    setError("");

    try {
      const res = await axios.post("/users", form);

      setMessage(res.data.message || t.userCreatedSuccessfully);
      setForm({
        name: "",
        email: "",
        password: "",
        role: "staff",
      });
      setShowCreateUser(false);
      refreshAll();
    } catch (err) {
      console.error(err);
      if (err.response?.data?.errors) {
        const firstError = Object.values(err.response.data.errors)[0][0];
        setError(firstError);
      } else {
        setError(err.response?.data?.message || t.errorCreatingUser);
      }
    }
  };

  const openEdit = (user) => {
    setMessage("");
    setError("");
    setEditForm({
      id: user.id,
      name: user.name,
      email: user.email,
    });
  };

  const cancelEdit = () => {
    setEditForm({
      id: null,
      name: "",
      email: "",
    });
  };

  const updateUser = async (e) => {
    e.preventDefault();
    setMessage("");
    setError("");

    try {
      const res = await axios.put(
        `/users/${editForm.id}`,
        {
          name: editForm.name,
          email: editForm.email,
        },
      );

      setMessage(res.data.message || t.userUpdatedSuccessfully);
      cancelEdit();
      refreshAll();
    } catch (err) {
      console.error(err);
      if (err.response?.data?.errors) {
        const firstError = Object.values(err.response.data.errors)[0][0];
        setError(firstError);
      } else {
        setError(err.response?.data?.message || t.errorUpdatingUser);
      }
    }
  };

  const openPasswordReset = (user) => {
    setMessage("");
    setError("");
    setPasswordForm({
      id: user.id,
      password: "",
      confirmPassword: "",
    });
  };

  const cancelPasswordReset = () => {
    setPasswordForm({
      id: null,
      password: "",
      confirmPassword: "",
    });
  };

  const resetPassword = async (e) => {
    e.preventDefault();
    setMessage("");
    setError("");


    try {
      const res = await axios.put(
        `/users/${passwordForm.id}/reset-password`,
        {
          password: passwordForm.password,
          confirm_password: passwordForm.confirmPassword,
        },
      );

      setMessage(res.data.message || t.passwordResetSuccessfully);
      cancelPasswordReset();
    } catch (err) {
      console.error(err);
      if (err.response?.data?.errors) {
        const firstError = Object.values(err.response.data.errors)[0][0];
        setError(firstError);
      } else {
        setError(err.response?.data?.message || t.errorResettingPassword);
      }
    }
  };

  const changeRole = async (id, role) => {
    setMessage("");
    setError("");

    try {
      await axios.put(
        `/users/${id}/role`,
        { role }
      );

      setMessage(t.roleUpdatedSuccessfully);
      refreshAll();
    } catch (err) {
      console.error(err);
      setError(stateText[err.response?.data?.code] || t.errorUpdatingRole);
    }
  };

  const changeAccountState = async (user) => {
    if (pendingChanges.current.has(user.id)) return;
    const action = user.is_active ? "deactivate" : "reactivate";
    pendingChanges.current.add(user.id);
    setPendingIds([...pendingChanges.current]);
    try {
      const confirmed = await confirmToast(stateText[`${action}Confirm`], {
        confirmText: stateText[action], cancelText: t.cancel,
      });
      if (!confirmed) return;
      setMessage(""); setError("");
      await axios.put(`/users/${user.id}/${action}`);
      setMessage(stateText[`${action}Success`]);
      refreshAll();
    } catch (err) {
      const code = err.response?.data?.code;
      const allowed = ["self_deactivation", "last_active_admin", "management_account_required", "forbidden", "unauthenticated"];
      setError(allowed.includes(code) ? stateText[code] : err.response?.status === 401 ? stateText.unauthenticated : err.response?.status === 403 ? stateText.forbidden : stateText.failed);
    } finally {
      pendingChanges.current.delete(user.id);
      setPendingIds([...pendingChanges.current]);
    }
  };

  const applyRoleFilter = (role) => {
    setRoleFilter((current) => (current === role ? "all" : role));
  };

  const selectedEditUser = users.find((user) => user.id === editForm.id);
  const resetUser = users.find((user) => user.id === passwordForm.id);
  const roleProtected = selectedEditUser?.id === currentUser?.id
    || (selectedEditUser?.role === "admin" && selectedEditUser?.is_active && activeAdminCount <= 1);
  const renderRoleBadge = (role) => (
    <span className={`admin-users-role-badge ${role?.toLowerCase() === "admin" ? "admin" : "staff"}`}>
      <i className={`bi ${role?.toLowerCase() === "admin" ? "bi-shield-check" : "bi-person-badge"}`} aria-hidden="true" />
      {t[role] || role}
    </span>
  );
  const renderStatusBadge = (user) => <span className={`admin-users-status-badge ${user.is_active ? "active" : "inactive"}`}>{user.is_active ? stateText.active : stateText.inactive}</span>;
  const actions = (u, surface) => {
    const key = `${surface}-${u.id}`;
    const disableDeactivate = u.id === currentUser?.id || (u.role === "admin" && u.is_active && activeAdminCount <= 1);
    return <div className="admin-users-actions">
      <button className="btn btn-primary btn-sm" onClick={() => { setOpenMenu(null); openEdit(u); }}><i className="bi bi-pencil" aria-hidden="true" /> {t.edit}</button>
      <AdminProductMoreMenu open={openMenu === key} onToggle={() => setOpenMenu(openMenu === key ? null : key)} onClose={() => setOpenMenu(null)} label={t.productActionsMore}>
        {u.is_active && <button type="button" onClick={() => openPasswordReset(u)}><i className="bi bi-key" aria-hidden="true" />{t.resetPassword}</button>}
        {u.is_active && <hr role="separator" />}
        <button type="button" disabled={pendingIds.includes(u.id) || (u.is_active && disableDeactivate)} onClick={() => changeAccountState(u)}><i className={`bi ${u.is_active ? "bi-person-slash" : "bi-person-check"}`} aria-hidden="true" />{u.is_active ? stateText.deactivate : stateText.reactivate}</button>
      </AdminProductMoreMenu>
    </div>;
  };

  return (
    <div className="admin-users-page users-cleanup">
      <section className="admin-users-header">
        <h1>{t.usersStaffAccounts}</h1>
        <button type="button" className="btn btn-primary" onClick={() => { setOpenMenu(null); setShowCreateUser(true); }}><i className="bi bi-person-plus" aria-hidden="true" /> {t.addUser}</button>
      </section>
      <section className="admin-users-summary-grid">
        <button type="button" className={`admin-users-summary-card ${roleFilter === "all" ? "active" : ""}`} onClick={() => setRoleFilter("all")}>
          <i className="bi bi-people" aria-hidden="true" /><span>{t.usersStaffAccounts}</span>{" "}<strong>{managementUserCount}</strong>
        </button>
        <button type="button" className={`admin-users-summary-card danger ${roleFilter === "admin" ? "active" : ""}`} onClick={() => applyRoleFilter("admin")}>
          <i className="bi bi-shield-check" aria-hidden="true" /><span>{t.adminUsersAdmins}</span>{" "}<strong>{adminCount}</strong>
        </button>
        <button type="button" className={`admin-users-summary-card warning ${roleFilter === "staff" ? "active" : ""}`} onClick={() => applyRoleFilter("staff")}>
          <i className="bi bi-person-badge" aria-hidden="true" /><span>{t.staff}</span>{" "}<strong>{staffCount}</strong>
        </button>
      </section>
      <section className="admin-users-panel admin-users-filter-panel">
        <div className="admin-users-panel-heading"><h2><i className="bi bi-funnel" aria-hidden="true" />{t.adminCustomersSearchFilters}</h2>
          <small>{t.showingUsersOfTotal.replace("{count}", filteredUsers.length).replace("{total}", managementUserCount)}</small>
        </div>
        <div className="admin-users-filter-grid">
          <label><span>{t.adminUsersSearch}</span><div className="admin-users-input-icon"><i className="bi bi-search" aria-hidden="true" />
            <input type="search" className="form-control" placeholder={t.searchAdminStaffPlaceholder} value={search} onChange={(e) => setSearch(e.target.value)} />
          </div></label>
          <label><span>{t.role}</span><div className="admin-users-input-icon"><i className="bi bi-filter" aria-hidden="true" />
            <select className="form-select" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
              <option value="all">{t.allAdminStaffRoles}</option><option value="admin">{t.admin}</option><option value="staff">{t.staff}</option>
            </select>
          </div></label>
          <label><span>{stateText.filter}</span><select className="form-select" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="all">{stateText.all}</option><option value="active">{stateText.active}</option><option value="inactive">{stateText.inactive}</option>
          </select></label>
        </div>
      </section>
      <section className="admin-users-panel admin-users-table-panel">
        <div className="table-responsive admin-users-table-wrap"><table className="table align-middle admin-users-table mb-0">
          <thead><tr><th>{t.user}</th><th>{t.email}</th><th>{t.role}</th><th>{stateText.filter}</th><th>{t.actions}</th></tr></thead>
          <tbody>{currentUsers.length ? currentUsers.map((u) => <tr key={u.id}>
            <td><div className="admin-users-person"><UserAvatar user={u} className="admin-users-avatar" fallback={getUserInitials(u.name)} /><strong>{u.name}</strong></div></td>
            <td><span className="admin-users-email" title={u.email}>{u.email}</span></td>
            <td>{renderRoleBadge(u.role)}</td><td>{renderStatusBadge(u)}</td><td>{actions(u, "table")}</td>
          </tr>) : <tr><td colSpan="5">{t.noUsersFound}</td></tr>}</tbody>
        </table></div>
        <div className="admin-users-mobile-list">{currentUsers.length ? currentUsers.map((u) => <article className="admin-users-mobile-card" key={u.id}>
          <div className="admin-users-mobile-card-head"><UserAvatar user={u} className="admin-users-avatar" fallback={getUserInitials(u.name)} /><div><strong>{u.name}</strong><small className="admin-users-email" title={u.email}>{u.email}</small></div></div>
          {renderRoleBadge(u.role)}{renderStatusBadge(u)}{actions(u, "mobile")}
        </article>) : <div className="admin-users-empty">{t.noUsersFound}</div>}</div>
      </section>
      <div className="admin-users-pagination">
        <button className="btn btn-outline-dark btn-sm" onClick={() => setCurrentPage((prev) => prev - 1)} disabled={currentPage === 1}>{t.previous}</button>
        <span>{t.pageOf.replace("{current}", currentPage).replace("{total}", totalPages || 1)}</span>
        <button className="btn btn-outline-dark btn-sm" onClick={() => setCurrentPage((prev) => prev + 1)} disabled={currentPage === totalPages || totalPages === 0}>{t.next}</button>
      </div>
      {showCreateUser && <UserDialog title={t.adminUsersAddTitle} closeLabel={t.close} onClose={() => setShowCreateUser(false)}>
        <form onSubmit={createUser}><div className="admin-users-form-grid">
          <label><span>{t.name}</span><input type="text" name="name" className="form-control" value={form.name} onChange={handleChange} placeholder={t.enterName} required /></label>
          <label><span>{t.email}</span><input type="email" name="email" className="form-control" value={form.email} onChange={handleChange} placeholder={t.enterEmail} required /></label>
          <label><span>{t.password}</span><input type="password" name="password" className="form-control" value={form.password} onChange={handleChange} placeholder={t.enterPassword} required /></label>
          <label><span>{t.role}</span><select name="role" className="form-select" value={form.role} onChange={handleChange}><option value="staff">{t.staff}</option><option value="admin">{t.admin}</option></select></label>
        </div><footer><button type="submit" className="btn btn-primary"><i className="bi bi-person-plus" aria-hidden="true" /> {t.addUser}</button><button type="button" className="btn btn-outline-secondary" onClick={() => setShowCreateUser(false)}>{t.cancel}</button></footer></form>
        {error && <p className="text-danger" role="alert">{error}</p>}
      </UserDialog>}
      {editForm.id && <UserDialog title={t.editUser} closeLabel={t.close} onClose={cancelEdit}>
        <form onSubmit={updateUser}><div className="admin-users-form-grid">
          <label><span>{t.name}</span><input type="text" name="name" className="form-control" value={editForm.name} onChange={handleEditChange} required /></label>
          <label><span>{t.email}</span><input type="email" name="email" className="form-control" value={editForm.email} onChange={handleEditChange} required /></label>
        </div><footer><button type="submit" className="btn btn-primary">{t.save}</button><button type="button" className="btn btn-outline-secondary" onClick={cancelEdit}>{t.cancel}</button></footer></form>
        <div className="admin-users-edit-role"><label><span>{t.role}</span><select className="form-select" value={selectedEditUser?.role || "staff"} disabled={!selectedEditUser || roleProtected} onChange={(e) => changeRole(editForm.id, e.target.value)}><option value="staff">{t.staff}</option><option value="admin">{t.admin}</option></select></label><small>{t.adminUsersRoleImmediate}</small></div>
        {error && <p className="text-danger" role="alert">{error}</p>}
      </UserDialog>}
      {passwordForm.id && <UserDialog title={t.resetPassword} closeLabel={t.close} onClose={cancelPasswordReset}>
        <p className="admin-users-reset-person"><strong>{resetUser?.name}</strong><span>{resetUser?.email}</span></p>
        <form onSubmit={resetPassword}><div className="admin-users-form-grid">
          <label><span>{t.newPassword}</span><input type="password" name="password" className="form-control" value={passwordForm.password} onChange={handlePasswordChange} required /></label>
          <label><span>{t.confirmPassword}</span><input type="password" name="confirmPassword" className="form-control" value={passwordForm.confirmPassword} onChange={handlePasswordChange} required /></label>
        </div><footer><button type="submit" className="btn btn-primary">{t.save}</button><button type="button" className="btn btn-outline-secondary" onClick={cancelPasswordReset}>{t.cancel}</button></footer></form>
        {error && <p className="text-danger" role="alert">{error}</p>}
      </UserDialog>}
    </div>
  );
}

function UserDialog({ title, closeLabel, onClose, children }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement;
    element.showModal();
    return () => { element.close(); if (previous?.isConnected) previous.focus(); };
  }, []);
  return <dialog ref={dialog} className="admin-users-dialog" aria-labelledby="admin-users-dialog-title" onCancel={onClose} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <header><h2 id="admin-users-dialog-title">{title}</h2><button type="button" className="btn-close" aria-label={closeLabel} onClick={onClose} /></header>
    {children}
  </dialog>;
}
