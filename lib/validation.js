import { ACCOUNT_STATUSES, ROLES } from './rbac.js';

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PHONE_REGEX = /^\d{10}$/;
export const ALLOWED_GENDERS = ['Male', 'Female', 'Other', 'Prefer not to say'];
export const ALLOWED_EMPLOYMENT_TYPES = ['Full-Time', 'Part-Time', 'Contract', 'Intern'];

export function validateAdminEmployeeCreate(body) {
  const employeeId = String(body.employeeId || '').trim();
  const name = String(body.name || '').trim();
  const gender = String(body.gender || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const phone = String(body.phone || '').trim();
  const department = String(body.department || '').trim();
  const designation = String(body.designation || '').trim();
  const employmentType = String(body.employmentType || 'Full-Time').trim();
  const address = String(body.address || '').trim();
  const role = String(body.role || 'EMPLOYEE').trim();
  const managerId = body.managerId ? String(body.managerId).trim() : null;
  const departmentId = body.departmentId ? String(body.departmentId).trim() : null;

  if (!employeeId || employeeId.length > 32) {
    return { error: 'Employee ID is required and cannot exceed 32 characters.' };
  }
  if (!name || name.length > 100) {
    return { error: 'Full name is required and cannot exceed 100 characters.' };
  }
  if (!ALLOWED_GENDERS.includes(gender)) {
    return { error: 'Please select a valid gender.' };
  }
  if (!EMAIL_REGEX.test(email)) {
    return { error: 'Please enter a valid email address.' };
  }
  if (!PHONE_REGEX.test(phone)) {
    return { error: 'Mobile number must be exactly 10 digits.' };
  }
  if (!department || department.length > 60) {
    return { error: 'Department is required and cannot exceed 60 characters.' };
  }
  if (designation.length > 80) {
    return { error: 'Designation cannot exceed 80 characters.' };
  }
  if (!ALLOWED_EMPLOYMENT_TYPES.includes(employmentType)) {
    return { error: 'Invalid employment type.' };
  }
  if (!address || address.length > 300) {
    return { error: 'Address is required and cannot exceed 300 characters.' };
  }
  if (!ROLES.includes(role)) {
    return { error: 'Invalid role selected.' };
  }

  return {
    data: {
      employeeId,
      name,
      gender,
      email,
      phone,
      department,
      designation: designation || null,
      employmentType,
      address,
      role,
      managerId,
      departmentId,
    },
  };
}

export function validateActivationInput(body) {
  const token = String(body.token || '').trim();
  const password = String(body.password || '');
  const phone = body.phone !== undefined ? String(body.phone || '').trim() : undefined;
  const address = body.address !== undefined ? String(body.address || '').trim() : undefined;

  if (!token) {
    return { error: 'Activation token is required.' };
  }
  if (password.length < 8 || password.length > 128) {
    return { error: 'Password must be between 8 and 128 characters.' };
  }
  if (phone !== undefined && !PHONE_REGEX.test(phone)) {
    return { error: 'Mobile number must be exactly 10 digits.' };
  }
  if (address !== undefined && (!address || address.length > 300)) {
    return { error: 'Address cannot be empty or exceed 300 characters.' };
  }

  return { data: { token, password, phone, address } };
}

export function validateAccountStatus(status) {
  return ACCOUNT_STATUSES.includes(status);
}

export function validateSelfSignupInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }
  const name = String(body.name || '').trim();
  const gender = String(body.gender || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const phone = String(body.phone || '').trim();
  const department = String(body.department || '').trim();
  const designation = String(body.designation || '').trim();
  const employmentType = String(body.employmentType || 'Full-Time').trim();
  const workLocation = String(body.workLocation || '').trim();
  const address = String(body.address || '').trim();
  const password = String(body.password || '');

  if (name.length < 2 || name.length > 100) {
    return { error: 'Full name must be between 2 and 100 characters.' };
  }
  if (!ALLOWED_GENDERS.includes(gender)) {
    return { error: 'Please select a valid gender.' };
  }
  if (!EMAIL_REGEX.test(email)) {
    return { error: 'Please enter a valid work or personal email address.' };
  }
  if (!PHONE_REGEX.test(phone)) {
    return { error: 'Mobile number must be exactly 10 digits.' };
  }
  if (department.length < 2 || department.length > 60) {
    return { error: 'Department is required (2-60 characters).' };
  }
  if (designation.length < 2 || designation.length > 80) {
    return { error: 'Designation / Job Title is required (2-80 characters).' };
  }
  if (employmentType.length < 2 || employmentType.length > 40) {
    return { error: 'Please select or enter a valid employment type (2-40 characters).' };
  }
  if (workLocation.length < 2 || workLocation.length > 80) {
    return { error: 'Work location is required (2-80 characters).' };
  }
  if (address.length < 5 || address.length > 300) {
    return { error: 'Address must be between 5 and 300 characters.' };
  }
  if (password.length < 8 || password.length > 128) {
    return { error: 'Password must be between 8 and 128 characters.' };
  }

  return {
    data: {
      name,
      gender,
      email,
      phone,
      department,
      designation,
      employmentType,
      workLocation,
      address,
      password,
    },
  };
}

export function validateSelfSignupAccountInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }
  const name = String(body.name || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');

  if (name.length < 2 || name.length > 100) {
    return { error: 'Full name must be between 2 and 100 characters.' };
  }
  if (!EMAIL_REGEX.test(email)) {
    return { error: 'Please enter a valid email address.' };
  }
  if (password.length < 8 || password.length > 128) {
    return { error: 'Password must be between 8 and 128 characters.' };
  }
  return { data: { name, email, password } };
}

export function validateOnboardingProfileInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }
  const phone = String(body.phone || '').trim();
  const gender = String(body.gender || '').trim();
  const address = String(body.address || '').trim();
  const department = String(body.department || '').trim();
  const designation = String(body.designation || '').trim();
  const employmentType = String(body.employmentType || 'Full-Time').trim();
  const workLocation = String(body.workLocation || '').trim();
  const dateOfBirth = body.dateOfBirth ? String(body.dateOfBirth).trim() : null;
  const joiningDate = body.joiningDate ? String(body.joiningDate).trim() : null;
  const maritalStatus = body.maritalStatus ? String(body.maritalStatus).trim() : null;
  const emergencyContact = body.emergencyContact ? String(body.emergencyContact).trim() : null;

  if (!PHONE_REGEX.test(phone)) {
    return { error: 'Contact number must be exactly 10 digits.' };
  }
  if (!ALLOWED_GENDERS.includes(gender)) {
    return { error: 'Please select a valid gender.' };
  }
  if (address.length < 5 || address.length > 300) {
    return { error: 'Address must be between 5 and 300 characters.' };
  }
  if (department.length < 2 || department.length > 60) {
    return { error: 'Please select a valid department.' };
  }
  if (designation.length < 2 || designation.length > 80) {
    return { error: 'Please select a valid designation.' };
  }
  if (employmentType.length < 2 || employmentType.length > 40) {
    return { error: 'Please select or enter a valid employment type (2-40 characters).' };
  }
  if (workLocation.length < 2 || workLocation.length > 80) {
    return { error: 'Please select a valid work location.' };
  }
  if (dateOfBirth && !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) {
    return { error: 'Date of birth must be YYYY-MM-DD.' };
  }
  if (joiningDate && !/^\d{4}-\d{2}-\d{2}$/.test(joiningDate)) {
    return { error: 'Joining date must be YYYY-MM-DD.' };
  }
  if (emergencyContact && !PHONE_REGEX.test(emergencyContact)) {
    return { error: 'Emergency contact number must be exactly 10 digits.' };
  }

  return {
    data: {
      phone,
      gender,
      address,
      department,
      designation,
      employmentType,
      workLocation,
      dateOfBirth,
      joiningDate,
      maritalStatus,
      emergencyContact,
    },
  };
}
