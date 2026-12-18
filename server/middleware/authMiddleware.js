import ShopOwner from "../models/ShopOwner.js";
import Shop from "../models/Shop.js";

export async function requireShopOwner(req,res,next) {
  const {ownerId,shopId,passwordChangedAt} = req.session;
  const deny = () => res.status(401).json({message:"Please sign in again."});
  if (!ownerId || !shopId) return deny();
  const owner = await ShopOwner.findOne({_id:ownerId,shop:shopId,isActive:true});
  if (!owner || owner.passwordChangedAt.getTime() !== passwordChangedAt) return deny();
  const shop = await Shop.findOne({_id:shopId,shopId:owner.shopId,isActive:true});
  if (!shop) return deny();
  req.owner = owner;
  req.shop = shop;
  if (owner.mustChangePassword && !req.path.endsWith("/password/change")) {
    res.status(403).json({
      message: "Change the temporary password before using the owner portal.",
      code: "PASSWORD_CHANGE_REQUIRED",
    });
    return;
  }
  next();
}
