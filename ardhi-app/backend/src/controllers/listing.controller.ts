import { Request, Response } from 'express';
import * as ListingService from '../services/listing.service';
import * as respond from '../utils/response';

export const createListing = async (req: Request, res: Response): Promise<void> => {
  try {
    const sellerId = req.user!.sub;
    const isPremium = req.user!.tier === 'premium';
    const listingId = await ListingService.createListing(sellerId, req.body, isPremium);

    // Attach media if files were uploaded in the same multipart request
    const files = req.files as { [fieldname: string]: Express.Multer.File[] } | undefined;
    if (files) {
      const photos = files['photos'] || [];
      const video = files['video']?.[0];
      if (photos.length > 0 || video) {
        await ListingService.attachMedia(listingId, photos, video);
      }
    }

    respond.created(res, { id: listingId }, 'Listing created and is now live');
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to create listing';
    respond.badRequest(res, msg);
  }
};

export const uploadMedia = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    // Verify ownership
    const { rows } = await import('../config/database').then(m =>
      m.db.query('SELECT seller_id FROM listings WHERE id=$1', [id])
    );
    if (!rows[0]) { respond.notFound(res, 'Listing not found'); return; }
    if (rows[0].seller_id !== req.user!.sub && req.user!.role !== 'admin') {
      respond.forbidden(res); return;
    }

    const files = req.files as { [fieldname: string]: Express.Multer.File[] } | undefined;
    const photos = files?.['photos'] || [];
    const video  = files?.['video']?.[0];

    await ListingService.attachMedia(id, photos, video);
    respond.ok(res, null, 'Media uploaded');
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Upload failed';
    respond.badRequest(res, msg);
  }
};

export const getListings = async (req: Request, res: Response): Promise<void> => {
  try {
    const isPremium = req.user?.tier === 'premium' || req.user?.role === 'admin';
    const filters = {
      county:           req.query.county as string,
      min_price:        req.query.min_price ? Number(req.query.min_price) : undefined,
      max_price:        req.query.max_price ? Number(req.query.max_price) : undefined,
      min_area_acres:   req.query.min_area  ? Number(req.query.min_area)  : undefined,
      max_area_acres:   req.query.max_area  ? Number(req.query.max_area)  : undefined,
      payment_plan:     req.query.payment_plan as string | undefined,
      has_electricity:  req.query.electricity === 'true' ? true : req.query.electricity === 'false' ? false : undefined,
      has_water:        req.query.water === 'true' ? true : req.query.water === 'false' ? false : undefined,
      land_registry:    req.query.registry as string | undefined,
      date_from:        req.query.date_from as string,
      date_to:          req.query.date_to   as string,
      min_interest:     req.query.min_interest ? Number(req.query.min_interest) : undefined,
      page:             req.query.page  ? Number(req.query.page)  : 1,
      limit:            req.query.limit ? Number(req.query.limit) : 20,
      sort:             req.query.sort  as string | undefined,
    } as Parameters<typeof ListingService.getListingsForFree>[0];

    const result = isPremium
      ? await ListingService.getListingsForPremium(filters)
      : await ListingService.getListingsForFree(filters);

    respond.paginate(res, result.rows as unknown[], result.total, filters.page!, filters.limit!);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch listings';
    respond.serverError(res, msg);
  }
};

export const getListing = async (req: Request, res: Response): Promise<void> => {
  try {
    const isPremium = req.user?.tier === 'premium' || req.user?.role === 'admin';
    const listing = await ListingService.getListingById(
      req.params.id, isPremium, req.user?.sub
    );
    if (!listing) { respond.notFound(res, 'Listing not found'); return; }
    respond.ok(res, listing);
  } catch (err: unknown) {
    respond.serverError(res);
  }
};

export const getMyListings = async (req: Request, res: Response): Promise<void> => {
  try {
    const listings = await ListingService.getMyListings(req.user!.sub);
    respond.ok(res, listings);
  } catch {
    respond.serverError(res);
  }
};

export const updateListing = async (req: Request, res: Response): Promise<void> => {
  try {
    await ListingService.updateListing(req.params.id, req.user!.sub, req.body);
    respond.ok(res, null, 'Listing updated');
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Update failed';
    if (msg.includes('not found')) respond.notFound(res, msg);
    else if (msg.includes('Not your')) respond.forbidden(res, msg);
    else respond.badRequest(res, msg);
  }
};

export const markSold = async (req: Request, res: Response): Promise<void> => {
  try {
    await ListingService.markAsSold(req.params.id, req.user!.sub);
    respond.ok(res, null, 'Listing marked as sold');
  } catch {
    respond.serverError(res);
  }
};

export const toggleInterest = async (req: Request, res: Response): Promise<void> => {
  try {
    const result = await ListingService.toggleInterest(req.params.id, req.user!.sub);
    respond.ok(res, result);
  } catch {
    respond.serverError(res);
  }
};

export const rateListing = async (req: Request, res: Response): Promise<void> => {
  try {
    const stars = Number(req.body.stars);
    if (!stars || stars < 1 || stars > 5) {
      respond.badRequest(res, 'stars must be between 1 and 5');
      return;
    }
    await ListingService.rateListing(req.params.id, req.user!.sub, stars);
    respond.ok(res, null, 'Rating saved');
  } catch {
    respond.serverError(res);
  }
};
