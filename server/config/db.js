import mongoose from "mongoose";
import dns from "node:dns";

const dnsOrder = process.env.MONGODB_DNS_ORDER === "verbatim"
  ? "verbatim"
  : "ipv4first";

if (typeof dns.setDefaultResultOrder === "function") {
  dns.setDefaultResultOrder(dnsOrder);
}

const describeConnectionError = (error) => {
  const code = error?.code || error?.cause?.code;
  const message = error?.message || "Unknown MongoDB connection error";

  if (code === "ECONNREFUSED" || code === "ETIMEDOUT" || code === "ESERVFAIL") {
    return `${message}. Check outbound access to MongoDB Atlas on TCP 27017 and the network/DNS connection.`;
  }
  if (code === "ENOTFOUND" || code === "ENODATA") {
    return `${message}. Atlas DNS SRV/TXT records could not be resolved. Check DNS and retry.`;
  }
  if (code === 18 || code === "AtlasError" || /authentication failed/i.test(message)) {
    return `${message}. Check MONGODB_URI credentials and database user permissions.`;
  }
  if (/IP.*whitelist|IP.*allow|not authorized|not allowed/i.test(message)) {
    return `${message}. Check the Atlas Network Access entry for this machine's current IP.`;
  }
  return `${message}. Verify MONGODB_URI, Atlas DNS/network access, credentials, and TLS settings.`;
};

export const connectDB = async () => {
  try {
    const mongoURI = process.env.MONGODB_URI;

    if (!mongoURI) {
      throw new Error(
        "MONGODB_URI is missing from the environment file."
      );
    }

    const connection = await mongoose.connect(mongoURI, {
      serverSelectionTimeoutMS: 15000,
      connectTimeoutMS: 15000,
      socketTimeoutMS: 45000,
      family: dnsOrder === "ipv4first" ? 4 : 0,
    });

    console.log(
      `MongoDB connected successfully: ${connection.connection.host}`
    );

    return connection;

  } catch (error) {
    const actionableMessage = describeConnectionError(error);
    console.error("MongoDB connection failed:", actionableMessage);

    throw new Error(actionableMessage, { cause: error });
  }
};