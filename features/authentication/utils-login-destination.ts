export function loginDestination() {
  return new URLSearchParams(window.location.search).get("next") === "account-deletion"
    ? "/account-deletion/"
    : "/dashboard/";
}
