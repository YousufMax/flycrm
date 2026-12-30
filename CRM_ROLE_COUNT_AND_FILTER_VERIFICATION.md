# CRM Role Count & Filter Verification Report

**Date:** 2026-12-23
**Status:** PASS (Local) | **Production:** BLOCKED (Not pushed/deployed per user instruction)

## Changes Implemented
- `apps/web/src/app/directory/page.tsx` computes unique per-role employee counts from live database records (`roleCounts` `Map<roleCode, number>`, deduplicating per employee via `Set`).
- Added dynamic **RBAC Role Filter** dropdown (`All Roles (N)`, `<Role Name> (count)`) alongside Branch, Level, Status, Sort, and Search (now also matching `departmentName` and role names/codes).

## Test Results
- **Test F (Unique Employee & Role Counts):** PASS (`totalRows: 59`, `uniqueEmployees: 59`, `dmeRoleCount: 1` during active QA test; returned to `58` after cleanup).
- Pending onboarding records (`EmployeeOnboarding`) remain separated in the **Approvals** tab and are never mixed into active employee counts.

## Remaining / Production
- Production count verification is **BLOCKED** until deployment approval.
