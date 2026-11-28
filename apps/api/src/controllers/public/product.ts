import type { Request, Response, NextFunction } from 'express';
import { Product } from '../../models/Product.js';
import { ProductVariant } from '../../models/ProductVariant.js';
import { Review } from '../../models/Review.js';
import { sendSuccess, sendPaginated } from '../../utils/ApiResponse.js';
import { ApiError } from '../../utils/ApiError.js';
import mongoose from 'mongoose';

type RatingStats = {
  averageRating: number;
  reviewsCount: number;
  breakdown: Record<string, number>;
};

// Aggregates approved reviews for the given products so the storefront always
// shows the real, live rating/review count instead of any static value.
async function getRatingStatsMap(productIds: any[]): Promise<Map<string, RatingStats>> {
  const map = new Map<string, RatingStats>();
  if (!productIds || productIds.length === 0) return map;

  const ids = productIds
    .map((id) => {
      try {
        return new mongoose.Types.ObjectId(String(id));
      } catch {
        return null;
      }
    })
    .filter(Boolean);

  if (ids.length === 0) return map;

  const stats = await Review.aggregate([
    { $match: { productId: { $in: ids }, status: 'approved' } },
    {
      $group: {
        _id: '$productId',
        average: { $avg: '$rating' },
        count: { $sum: 1 },
        ratings: { $push: '$rating' },
      },
    },
  ]);

  for (const stat of stats) {
    const breakdown: Record<string, number> = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
    (stat.ratings as number[]).forEach((rating) => {
      const key = String(Math.round(rating));
      breakdown[key] = (breakdown[key] || 0) + 1;
    });

    map.set(String(stat._id), {
      averageRating: Math.round(stat.average * 10) / 10,
      reviewsCount: stat.count,
      breakdown,
    });
  }

  return map;
}

function attachRating<T extends Record<string, any>>(product: T, stats?: RatingStats) {
  return {
    ...product,
    averageRating: stats?.averageRating ?? 0,
    reviewsCount: stats?.reviewsCount ?? 0,
  };
}

function escapeRegex(str: string): string {
  return str.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
}

// Builds a case-insensitive, plural-tolerant regex from a search token so that
// "curtains" matches "Curtain", "blinds" matches "Blind", "drapes" matches
// "Drape", etc. Users rarely type the exact singular/plural form stored in the
// catalog, so this keeps search results intuitive.
function buildTokenRegex(token: string): RegExp {
  let pattern = escapeRegex(token);
  if (/ies$/i.test(pattern)) {
    pattern = pattern.replace(/ies$/i, '(?:y|ies?)');
  } else if (/es$/i.test(pattern)) {
    pattern = pattern.replace(/es$/i, 'e?s?');
  } else if (/s$/i.test(pattern)) {
    pattern = pattern.replace(/s$/i, 's?');
  }
  return new RegExp(pattern, 'i');
}

// Builds one $or condition per search token. Each token can match a product's
// name / tags / short description / attribute values (e.g. a color) or a
// related entity (room/collection/category/subcategory) name, so users can
// search freely with any combination like "yellow curtains". Matching related
// entities is what lets a query like "living room blue" work even though the
// product itself doesn't contain those words.
async function buildTokenConditions(tokens: string[]): Promise<any[]> {
  return Promise.all(
    tokens.map(async (token) => {
      const regex = buildTokenRegex(token);

      const [rooms, collections, categories, subCategories] = await Promise.all([
        mongoose.model('Room').find({ name: regex }).select('_id').lean(),
        mongoose.model('Collection').find({ name: regex }).select('_id').lean(),
        mongoose.model('Category').find({ name: regex }).select('_id').lean(),
        mongoose.model('SubCategory').find({ name: regex }).select('_id').lean(),
      ]);

      const orConditions: any[] = [
        { name: regex },
        { tags: regex },
        { shortDescription: regex },
        { 'attributes.values': regex },
      ];

      if (rooms.length) orConditions.push({ roomIds: { $in: rooms.map((r: any) => r._id) } });
      if (collections.length) orConditions.push({ collectionIds: { $in: collections.map((c: any) => c._id) } });
      if (categories.length) orConditions.push({ categoryIds: { $in: categories.map((c: any) => c._id) } });
      if (subCategories.length) orConditions.push({ subCategoryIds: { $in: subCategories.map((c: any) => c._id) } });

      return { $or: orConditions };
    }),
  );
}

export async function listProducts(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const skip = (page - 1) * limit;

    const { collection, category, subcategory, sort, q } = req.query;

    const query: any = {
      status: 'published',
      deletedAt: null,
    };

    if (q) {
      const qStr = q as string;
      const tokens = qStr
        .trim()
        .split(/\s+/)
        .filter((t) => t.length > 0);

      if (tokens.length === 1) {
        const [condition] = await buildTokenConditions(tokens);
        query.$or = condition.$or;
      } else if (tokens.length > 1) {
        query.$and = await buildTokenConditions(tokens);
      }
    }

    if (req.query.featured === 'true') {
      query.isFeatured = true;
    }
    
    if (req.query.bestseller === 'true') {
      query.isBestSeller = true;
    }

    // New Arrivals: same behaviour as Best Sellers — only products the admin
    // explicitly marked as "New Arrival" are returned.
    if (req.query.newArrival === 'true') {
      query.isNewArrival = true;
    }

    if (req.query.room) {
      const roomStr = req.query.room as string;
      if (mongoose.Types.ObjectId.isValid(roomStr)) {
        query.roomIds = new mongoose.Types.ObjectId(roomStr);
      } else {
        const roomDoc = await mongoose.model('Room').findOne({ slug: roomStr }).lean();
        if (roomDoc) query.roomIds = (roomDoc as any)._id;
      }
    }

    if (collection) {
      const collStr = collection as string;
      if (mongoose.Types.ObjectId.isValid(collStr)) {
        query.collectionIds = new mongoose.Types.ObjectId(collStr);
      } else {
        const collDoc = await mongoose.model('Collection').findOne({ slug: collStr }).lean();
        if (collDoc) query.collectionIds = (collDoc as any)._id;
      }
    }

    if (category) {
      const catStr = category as string;
      if (mongoose.Types.ObjectId.isValid(catStr)) {
        query.categoryIds = new mongoose.Types.ObjectId(catStr);
      } else {
        const catDoc = await mongoose.model('Category').findOne({ slug: catStr }).lean();
        if (catDoc) query.categoryIds = (catDoc as any)._id;
      }
    }

    if (subcategory) {
      const subCatStr = subcategory as string;
      if (mongoose.Types.ObjectId.isValid(subCatStr)) {
        query.subCategoryIds = new mongoose.Types.ObjectId(subCatStr);
      } else {
        const subCatDoc = await mongoose.model('SubCategory').findOne({ slug: subCatStr }).lean();
        if (subCatDoc) query.subCategoryIds = (subCatDoc as any)._id;
      }
    }

    if (req.query.color) {
      // Escape special characters just in case, but assume colorStr is like "Blue"
      const colorStr = (req.query.color as string).replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
      query.attributes = {
        $elemMatch: {
          name: { $regex: /^color$/i },
          // Match exactly the color, or the color followed by anything in parentheses e.g. "BLUE (#123456)"
          values: { $regex: new RegExp(`^${colorStr}(?:\\s*\\(.*\\))?$`, 'i') }
        }
      };
    }

    const minPrice = req.query.minPrice ? Number(req.query.minPrice) : undefined;
    const maxPrice = req.query.maxPrice ? Number(req.query.maxPrice) : undefined;
    const inStock = req.query.inStock === 'true';

    // Pre-filter by variant properties (price and stock)
    if (minPrice !== undefined || maxPrice !== undefined || inStock) {
      const variantMatch: any = { isActive: true, deletedAt: null };

      if (minPrice !== undefined && !isNaN(minPrice)) variantMatch.price = { ...(variantMatch.price || {}), $gte: minPrice };
      if (maxPrice !== undefined && !isNaN(maxPrice)) variantMatch.price = { ...(variantMatch.price || {}), $lte: maxPrice };

      if (inStock) {
        const inStockPipeline: any[] = [
          { $match: variantMatch },
          {
            $lookup: {
              from: 'inventories',
              localField: '_id',
              foreignField: 'variantId',
              as: 'inventory'
            }
          },
          { $unwind: { path: '$inventory', preserveNullAndEmptyArrays: true } },
          {
            $match: {
              $or: [
                { 'inventory.available': { $gt: 0 } },
                { 'inventory.trackInventory': false },
                { 'inventory.allowBackorder': true },
                { inventory: { $exists: false } } // Treat missing inventory as available if system allows
              ]
            }
          },
          { $group: { _id: '$productId' } }
        ];
        
        const matchingProductIds = await mongoose.model('ProductVariant').aggregate(inStockPipeline);
        query._id = { $in: matchingProductIds.map(doc => doc._id) };
      } else {
        // Price filter must match the price the customer actually sees on the
        // card (the cheapest active variant), otherwise filtering 2000-3000
        // would return products displayed at ₹849 just because one large-size
        // variant happens to fall in that range.
        const pricePipeline: any[] = [
          { $match: { isActive: true, deletedAt: null } },
          { $group: { _id: '$productId', minPrice: { $min: '$price' } } },
        ];

        if (minPrice !== undefined || maxPrice !== undefined) {
          const priceMatch: any = {};
          if (minPrice !== undefined && !isNaN(minPrice)) priceMatch.$gte = minPrice;
          if (maxPrice !== undefined && !isNaN(maxPrice)) priceMatch.$lte = maxPrice;
          pricePipeline.push({ $match: { minPrice: priceMatch } });
        }

        const matchingVariants = await mongoose.model('ProductVariant').aggregate(pricePipeline);
        query._id = { $in: matchingVariants.map((v: any) => v._id) };
      }
    }

    // Explicit product list (used by CMS "Product Collection" pages).
    // Applied with $and so it narrows, rather than replaces, any _id filter above.
    if (typeof req.query.ids === 'string' && req.query.ids.trim()) {
      const ids = req.query.ids
        .split(',')
        .map((id) => id.trim())
        .filter((id) => mongoose.Types.ObjectId.isValid(id))
        .map((id) => new mongoose.Types.ObjectId(id));
      query.$and = [...(query.$and || []), { _id: { $in: ids } }];
    }

    let sortOptions: any = { createdAt: -1 };
    if (sort === 'price_asc') sortOptions = { 'variants.0.price': 1 }; // Requires aggregation for perfect sorting
    if (sort === 'price_desc') sortOptions = { 'variants.0.price': -1 };
    // Sort dropdown "Best Sellers" option sends sort=bestseller_auto
    if (sort === 'bestseller_auto') sortOptions = { salesCount: -1, createdAt: -1 };

    // Auto best seller sorting (by highest salesCount) — used by homepage widget
    if (req.query.bestseller_auto === 'true') {
      sortOptions = { salesCount: -1, createdAt: -1 };
    }

    const projection = {};

    // For simplicity in Phase 2, we fetch products and populate variants
    const [products, total] = await Promise.all([
      Product.find(query, projection)
        .sort(sortOptions)
        .skip(skip)
        .limit(limit)
        .populate({
          path: 'roomIds',
          select: 'name slug',
        })
        .lean(),
      Product.countDocuments(query),
    ]);

    const productIds = products.map((p: any) => p._id);
    const [variants, ratingMap] = await Promise.all([
      ProductVariant.find({
        productId: { $in: productIds },
        isActive: true,
        deletedAt: null,
      }).sort({ price: 1 }).lean(),
      getRatingStatsMap(productIds),
    ]);

    // Map variants + live rating stats back to products
    const productsWithVariants = products.map((product: any) =>
      attachRating(
        {
          ...product,
          variants: variants.filter((v: any) => v.productId?.toString() === product._id?.toString()),
        },
        ratingMap.get(String(product._id)),
      ),
    );

    sendPaginated(res, productsWithVariants, {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
      hasPreviousPage: page > 1,
    });
  } catch (error) {
    next(error);
  }
}

const colorHexMap: Record<string, string> = {
  'Ivory': '#F5F1E8',
  'Beige': '#D9CFC1',
  'Sage': '#7C9885',
  'Charcoal': '#2B3138',
  'Navy': '#2E4570',
  'Blush': '#DDBFC9',
  'White': '#FFFFFF',
  'Black': '#000000',
  'Red': '#FF0000',
  'Blue': '#0000FF',
  'Green': '#00FF00',
  'Yellow': '#FFFF00',
  'Grey': '#808080',
  'Brown': '#A52A2A',
};

export async function getAvailableColors(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const products = await Product.find({ status: 'published', deletedAt: null }).select('attributes').lean();
    
    const colorsSet = new Set<string>();
    
    products.forEach((product: any) => {
      product.attributes?.forEach((attr: any) => {
        if (attr.name.toLowerCase() === 'color') {
          attr.values.forEach((val: string) => colorsSet.add(val));
        }
      });
    });

    const colors = Array.from(colorsSet).map((rawColor, index) => {
      // Parse "BLUE (#0122c6)" or similar
      const match = rawColor.match(/^(.*?)\s*\(\s*(#[0-9A-Fa-f]{3,6})\s*\)$/);
      let label = rawColor.trim();
      let hex = '';

      if (match) {
        label = match[1].trim();
        hex = match[2];
      }

      // Title case the label (e.g. "BLUE" -> "Blue")
      label = label.charAt(0).toUpperCase() + label.slice(1).toLowerCase();

      // Fallback hex logic if no hex in string
      if (!hex) {
        const mapKey = Object.keys(colorHexMap).find(k => k.toLowerCase() === label.toLowerCase());
        hex = mapKey ? colorHexMap[mapKey] : '#CCCCCC';
      }

      return {
        id: index + 1,
        label,
        hex,
      };
    });

    // Remove duplicates that might happen after label normalization
    const uniqueColors = Array.from(new Map(colors.map(c => [c.label.toLowerCase(), c])).values());

    sendSuccess({ res, data: uniqueColors });
  } catch (error) {
    next(error);
  }
}

export async function getProductBySlug(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { slug } = req.params;

    const query: any = {
      status: 'published',
      deletedAt: null,
    };

    if (typeof slug === 'string' && mongoose.Types.ObjectId.isValid(slug)) {
      query.$or = [{ _id: slug }, { slug: slug }];
    } else {
      query.slug = slug;
    }

    const product = await Product.findOne(query)
      .populate('roomIds', 'name slug')
      .populate('collectionIds', 'name slug')
      .populate('categoryIds', 'name slug')
      .populate('subCategoryIds', 'name slug')
      .lean();

    if (!product) {
      throw ApiError.notFound('Product');
    }

    const [variants, ratingMap] = await Promise.all([
      ProductVariant.find({
        productId: product._id,
        isActive: true,
        deletedAt: null,
      }).lean(),
      getRatingStatsMap([product._id]),
    ]);

    const stats = ratingMap.get(String(product._id));

    sendSuccess({
      res,
      data: {
        ...attachRating(product, stats),
        variants,
        ratingBreakdown: stats?.breakdown ?? { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 },
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function searchProducts(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { q } = req.query;
    if (!q || typeof q !== 'string') {
      sendSuccess({ res, data: [] });
      return;
    }

    const qStr = q as string;
    const tokens = qStr
      .trim()
      .split(/\s+/)
      .filter((t) => t.length > 0);

    let query: any;
    if (tokens.length > 1) {
      query = {
        status: 'published',
        deletedAt: null,
        $and: await buildTokenConditions(tokens),
      };
    } else if (tokens.length === 1) {
      const [condition] = await buildTokenConditions(tokens);
      query = {
        status: 'published',
        deletedAt: null,
        $or: condition.$or,
      };
    } else {
      sendSuccess({ res, data: [] });
      return;
    }

    const products = await Product.find(query)
      .limit(10)
      .select('name slug images shortDescription')
      .lean();

    const productIds = products.map((p: any) => p._id);
    const [variants, ratingMap] = await Promise.all([
      ProductVariant.find({
        productId: { $in: productIds },
        isActive: true,
        deletedAt: null,
      }).sort({ price: 1 }).lean(),
      getRatingStatsMap(productIds),
    ]);

    const productsWithVariants = products.map((product: any) =>
      attachRating(
        {
          ...product,
          variants: variants.filter((v: any) => v.productId?.toString() === product._id?.toString()),
        },
        ratingMap.get(String(product._id)),
      ),
    );

    sendSuccess({ res, data: productsWithVariants });
  } catch (error) {
    next(error);
  }
}
