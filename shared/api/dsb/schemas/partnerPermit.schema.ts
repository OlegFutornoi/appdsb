import { z } from 'zod';

export const PARTNER_PERMIT_STATUSES = ['new', 'pending', 'confirmed', 'declined', 'cancelled'] as const;

export const partnerPermitShiftSchema = z
    .looseObject({
        id: z.string().min(1).optional(),
        order_shift_id: z.string().min(1).optional(),
        contractor_shift_id: z.string().min(1).optional(),
        date_start: z.string().min(1),
        date_end: z.string().min(1),
    })
    .refine((s) => Boolean(s.id || s.order_shift_id || s.contractor_shift_id), {
        message: 'Partner permit shift must specify id, order_shift_id, or contractor_shift_id',
    });

export const partnerPermitSchema = z.looseObject({
    id: z.string().min(1),
    status: z.enum(PARTNER_PERMIT_STATUSES),
    transfer_code: z.string().nullable().optional(),
    contractor_id: z.string().min(1).optional(),
    contractor: z
        .union([
            z.string().min(1),
            z
                .looseObject({
                    id: z.string().min(1).optional(),
                    phone: z.string().optional(),
                })
                .refine((c) => Boolean(c.id || c.phone), {
                    message: 'Partner permit contractor object must include id or phone',
                }),
        ])
        .optional(),
    order_id: z.string().min(1).optional(),
    destination_client_id: z.string().min(1).optional(),
    valid_from: z.string().nullable().optional(),
    valid_to: z.string().nullable().optional(),
    shifts: z.array(partnerPermitShiftSchema).optional(),
});

export const partnerPermitListResponseSchema = z.union([
    z.array(partnerPermitSchema),
    z.looseObject({
        count: z.number().int().nonnegative().optional(),
        results: z.array(partnerPermitSchema),
    }),
]);

export const partnerShiftEventResponseSchema = z.looseObject({
    result: z.string().min(1),
    status: z.string().optional(),
    contractor_shift_id: z.string().min(1).nullable().optional(),
    external_shift_id: z.string().min(1).nullable().optional(),
});

export type PartnerPermit = z.infer<typeof partnerPermitSchema>;
export type PartnerPermitShift = z.infer<typeof partnerPermitShiftSchema>;
export type PartnerShiftEventResponse = z.infer<typeof partnerShiftEventResponseSchema>;
