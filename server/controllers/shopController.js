import Shop from "../models/Shop.js";

export const getShopBySlug = async (req, res, next) => {
  try {
    const slug = req.params.slug.toLowerCase().trim();

    const shop = await Shop.findOne({
      slug,
      isActive: true,
    }).select(
      "shopId shopName slug address"
    );

    if (!shop) {
      return res.status(404).json({
        success: false,
        message: "Shop not found or currently unavailable.",
      });
    }

    return res.status(200).json({
      success: true,

      data: {
        shop,
      },
    });

  } catch (error) {
    next(error);
  }
};