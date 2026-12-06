import { Body, Controller, Post } from '@nestjs/common';
import { Public } from '../auth/auth.guard';
import { ReviewsService } from './reviews.service';

/**
 * Página pública de avaliação: o cliente dá a nota (1–5) sem login,
 * usando o token assinado enviado no WhatsApp.
 */
@Controller('api/public/reviews')
export class PublicReviewsController {
  constructor(private readonly service: ReviewsService) {}

  @Public()
  @Post()
  submit(@Body() body: Record<string, unknown>) {
    const token = typeof body?.token === 'string' ? body.token : '';
    const rating = Number(body?.rating);
    const comment = typeof body?.comment === 'string' ? body.comment : undefined;
    return this.service.submitPublic(token, { rating, comment });
  }
}