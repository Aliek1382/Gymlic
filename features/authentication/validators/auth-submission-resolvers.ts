import { zodResolver } from "@hookform/resolvers/zod";

import { loginSchema, signUpSchema } from "./auth-schemas";

export const resolveLoginSubmission = zodResolver(loginSchema);
export const resolveSignupSubmission = zodResolver(signUpSchema);
