function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing env ${name}`);
  return value;
}

export const env = {
  databaseUrl: required("DATABASE_URL"),
  origin: required("ORIGIN"),
  rpId: required("RP_ID"),
  sessionSecret: required("SESSION_SECRET"),
  port: Number(process.env.PORT ?? "3000"),
  rpName: "yogi",
};
