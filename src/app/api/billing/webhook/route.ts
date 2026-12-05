import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  completeLocalCheckoutPayment,
  verifyWebhookSignature,
} from '@/lib/billing/checkout-service';
import { normalizePlanTier } from '@/lib/billing/plans';

const WebhookEventSchema = z.object({
  event: z.enum(['checkout.completed', 'payment.succeeded']).default('checkout.completed'),
  sessionId: z.string().trim().min(1),
  userId: z.string().trim().optional(),
  planId: z.enum(['lite', 'standard', 'corporate']).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get('x-clasnet-signature');

    if (!verifyWebhookSignature(rawBody, signature)) {
      return NextResponse.json(
        { error: 'Signature webhook pembayaran tidak valid.' },
        { status: 401 }
      );
    }

    const jsonBody = JSON.parse(rawBody) as unknown;
    const parsed = WebhookEventSchema.safeParse(jsonBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Payload webhook tidak valid.' },
        { status: 400 }
      );
    }

    const result = completeLocalCheckoutPayment({
      sessionId: parsed.data.sessionId,
      userId: parsed.data.userId,
      planId: parsed.data.planId ? normalizePlanTier(parsed.data.planId) : undefined,
    });

    if (!result) {
      return NextResponse.json(
        { error: 'Sesi checkout tidak ditemukan atau tidak cocok.' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      received: true,
      session: result.session,
      plan: result.plan,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Gagal memproses webhook pembayaran.' },
      { status: 500 }
    );
  }
}
