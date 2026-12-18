import {queue, change} from "../controllers/ownerQueue.js";
import {details,download,removeDocument} from "../controllers/ownerFiles.js";
import express from "express";
import { rateLimit } from "express-rate-limit";
import {createSessionMiddleware} from "../config/session.js";
import {login,logout,getCurrentOwner,changeOwnerPassword} from "../controllers/authController.js";
import {requireShopOwner} from "../middleware/authMiddleware.js";
import { shopReport } from "../controllers/reportController.js";
import { CLIENT_ORIGIN } from "../config/clientOrigin.js";

const router = express.Router();
const wrap = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
let session;
router.use((req,res,next)=>{
  res.set("Cache-Control","no-store");
  if (["POST","DELETE"].includes(req.method) &&
      (req.get("Origin") !== CLIENT_ORIGIN || !req.is("application/json")))
    return res.status(403).json({message:"Open the portal at the configured client URL."});
  // Initialize once on first request, after the backend connects to Atlas.
  session ??= createSessionMiddleware();
  session(req,res,err => {
    if(err) return next(err);
    if(!req.session) return next(new Error("Sessions unavailable"));
    next();
  });
});
const limiter = rateLimit({windowMs:900000,limit:10,standardHeaders:true,legacyHeaders:false,
  skipSuccessfulRequests:true,message:{message:"Too many attempts. Try again in 15 minutes."}});
const passwordLimiter = rateLimit({windowMs:900000,limit:5,standardHeaders:true,legacyHeaders:false,
  message:{message:"Too many password attempts. Try again in 15 minutes."}});
router.post("/login",limiter,express.json({limit:"4kb"}),wrap(login));
router.post("/logout",wrap(logout));
router.post("/password/change",passwordLimiter,wrap(requireShopOwner),express.json({limit:"4kb"}),wrap(changeOwnerPassword));
router.get("/me",wrap(requireShopOwner),getCurrentOwner);
router.get("/orders",wrap(requireShopOwner),wrap(queue));
router.get("/orders/report",wrap(requireShopOwner),wrap(shopReport));
router.post("/orders/:orderId/change",wrap(requireShopOwner),express.json({limit:"4kb"}),wrap(change));
router.get("/orders/:orderId/files",wrap(requireShopOwner),wrap(details));
router.get("/orders/:orderId/files/:index",wrap(requireShopOwner),wrap(download));
router.delete("/orders/:orderId/files/:index",wrap(requireShopOwner),express.json({limit:"1kb"}),wrap(removeDocument));

router.use((err,req,res,next)=>{
  if(res.headersSent) return next(err);
  console.error("Owner API error",err.name,err.code ?? "");
  res.status(500).json({message:"Owner service unavailable. Check the backend terminal."});
});
export default router;
