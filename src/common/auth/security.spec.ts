/* eslint-disable @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-require-imports */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtModule, JwtService } from '@nestjs/jwt';
import * as request from 'supertest';

// Secreto solo para estas pruebas (nunca el JWT_SECRET real). Se fija antes de cargar los controladores,
// porque el guard lee el secreto al cargarse.
const TEST_SECRET = 'secreto-de-pruebas-seguridad';
process.env.JWT_SECRET = TEST_SECRET;

/* eslint-disable @typescript-eslint/no-var-requires */
const { PrismaService } = require('../../prisma/prisma.service');
const { CompanyController } = require('../../apis/company/company.controller');
const { CompanyService } = require('../../apis/company/company.service');
const { UserController } = require('../../apis/user/user.controller');
const { UserService } = require('../../apis/user/user.service');
const { GoogleMapsService } = require('../../apis/google-maps/google-maps.service');
const { AddressValidationService } = require('../../apis/validation/address-validation.service');
const { MessagesController } = require('../../apis/messages/messages.controller');
const { MessagesService } = require('../../apis/messages/messages.service');
const { SocketController } = require('../../apis/socket/socket.controller');
const { SocketService } = require('../../apis/socket/socket.service');
const { SocketGateway } = require('../../apis/socket/socket.gateway');
const { SaleController } = require('../../apis/sale/sale.controller');
const { SaleService } = require('../../apis/sale/sale.service');
const { ReservationController } = require('../../apis/reservation/reservation.controller');
const { ReservationService } = require('../../apis/reservation/reservation.service');
const { JobProposalController } = require('../../apis/job-proposal/job-proposal.controller');
const { JobProposalService } = require('../../apis/job-proposal/job-proposal.service');
const { NotificationController } = require('../../apis/notification/notification.controller');
const { NotificationService } = require('../../apis/notification/notification.service');
const { PersonnelController } = require('../../apis/personnel/personnel.controller');
const { PersonnelService } = require('../../apis/personnel/personnel.service');
const { StorageController } = require('../../apis/storage/storage.controller');
const { SupabaseStorageService } = require('../../apis/storage/supabase-storage.service');
/* eslint-enable @typescript-eslint/no-var-requires */

const OK = { status: 'success' };
/** Servicio falso: cualquier método responde OK (así se prueba solo quién puede entrar). */
const anyService = () =>
  new Proxy({}, { get: (_t, prop) => (prop === 'then' ? undefined : jest.fn().mockResolvedValue(OK)) });

// Datos de propiedad: usuario 7 es el dueño/participante; el 8 es un extraño.
const prisma = {
  company: { findUnique: jest.fn(async () => ({ owner_user_id: 7 })) },
  companyBranch: { findUnique: jest.fn(async () => ({ company_id: 50 })) },
  userCompanyMembership: { findFirst: jest.fn(async () => null) },
  chat: { findUnique: jest.fn(async () => ({ issuer_id: 7, receiver_id: 9 })) },
  message: { findUnique: jest.fn(async () => ({ issuer_id: 9, receiver_id: 7 })) },
  sale: { findUnique: jest.fn(async () => ({ customer_user_id: 9, seller_user_id: 7, company_id: null })) },
  reservation: {
    findUnique: jest.fn(async () => ({ issuer_id: 9, receiver_id: 7, personnel: null })),
  },
  jobProposal: { findUnique: jest.fn(async () => ({ issuer_id: 9, receiver_id: 7 })) },
  notification: { findUnique: jest.fn(async () => ({ user_id: 7 })) },
  personnel: { findUnique: jest.fn(async () => ({ user_id: null, company_id: 50 })) },
};

type Case = [method: 'get' | 'post' | 'patch' | 'put' | 'delete', url: string, body?: object];

describe('seguridad: rutas que antes no pedían sesión', () => {
  let app: INestApplication;
  const jwt = new JwtService({ secret: TEST_SECRET });
  const as = (sub: number) => `Bearer ${jwt.sign({ sub })}`;

  beforeAll(async () => {
    const services = [
      CompanyService, UserService, GoogleMapsService, AddressValidationService, MessagesService, SocketService,
      SocketGateway, SaleService, ReservationService, JobProposalService, NotificationService, PersonnelService,
      SupabaseStorageService,
    ];
    const mod = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: TEST_SECRET })],
      controllers: [
        CompanyController, UserController, MessagesController, SocketController, SaleController,
        ReservationController, JobProposalController, NotificationController, PersonnelController,
        StorageController,
      ],
      providers: [
        { provide: PrismaService, useValue: prisma },
        ...services
          .filter((s) => s !== CompanyService)
          .map((s) => ({ provide: s, useValue: anyService() })),
        {
          provide: CompanyService,
          useValue: new Proxy(
            { ownerOf: jest.fn(async () => 7) },
            {
              get: (t: Record<string, unknown>, prop: string) =>
                prop in t ? t[prop] : prop === 'then' ? undefined : jest.fn().mockResolvedValue(OK),
            },
          ),
        },
      ],
    }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: false, transform: true }));
    await app.init();
  });
  afterAll(() => app.close());

  const call = (c: Case, auth?: string) => {
    const [method, url, body] = c;
    let r = request(app.getHttpServer())[method](url);
    if (auth) r = r.set('Authorization', auth);
    return body ? r.send(body) : r;
  };

  // Rutas privadas: sin sesión 401, con la sesión de otro 403, con la propia 200/201
  const privateRoutes: Case[] = [
    ['get', '/user/get-user/worker/7'],
    ['get', '/user/get-user-by-id-my-profile/worker/7'],
    ['patch', '/user/update/worker/7', { first_name: 'X' }],
    ['delete', '/user/7'],
    ['get', '/user/professional-stats/7'],
    ['get', '/user/professional-transactions/7'],
    ['get', '/company/get-by-user-id/7'],
    ['patch', '/company/update/5', { legal_name: 'X' }],
    ['delete', '/company/delete/5'],
    ['get', '/messages/get-chat/7/9'],
    ['get', '/messages/get-chat-by-user/3/7'],
    ['get', '/messages/get-more-messages/3/7'],
    ['patch', '/messages/status/4', { proposal_status: 'accepted' }],
    ['get', '/socket/get-chats-user/7'],
    ['get', '/sale/get/user/7'],
    ['get', '/sale/get/company/50'],
    ['get', '/sale/12'],
    ['get', '/reservation/upcoming/user/7'],
    ['get', '/reservation/history/user/7'],
    ['get', '/reservation/get/user/7'],
    ['get', '/reservation/get/company/50'],
    ['get', '/reservation/detail/1'],
    ['post', '/reservation/complete/1', { worker_id: 7 }],
    ['get', '/job-proposal/user/7'],
    ['get', '/job-proposal/professional/7'],
    ['get', '/job-proposal/proposal-confirmed_payment/7'],
    ['get', '/job-proposal/1'],
    ['post', '/job-proposal/1/accept'],
    ['put', '/job-proposal/1/mark-read', { userId: 7 }],
    ['get', '/notification/get-notifications-by-user/7'],
    ['patch', '/notification/mark-all-as-read/7'],
    ['patch', '/notification/mark-as-read/3'],
    ['delete', '/notification/3'],
    ['get', '/personnel/get/company/50'],
    ['get', '/personnel/get-by-id/2'],
    ['delete', '/personnel/2'],
  ];

  it.each(privateRoutes)('%s %s: sin sesión → 401', async (...c) => {
    await call(c as Case).expect(401);
  });

  it.each(privateRoutes)('%s %s: sesión de otro usuario → 403', async (...c) => {
    await call(c as Case, as(8)).expect(403);
  });

  it.each(privateRoutes)('%s %s: su propia sesión → pasa', async (...c) => {
    const res = await call(c as Case, as(7));
    expect([200, 201]).toContain(res.status);
  });

  it('token firmado con otro secreto → 401', async () => {
    const forged = new JwtService({ secret: 'otro' }).sign({ sub: 7 });
    await call(['get', '/user/get-user/worker/7'], `Bearer ${forged}`).expect(401);
  });

  it('crear empresa: el dueño sale del token; a nombre de otro → 403', async () => {
    await call(['post', '/company/create', { owner_user_id: 9, legal_name: 'X' }], as(7)).expect(403);
    await call(['post', '/company/create', { owner_user_id: 7, legal_name: 'X' }]).expect(401);
  });

  it('miembro activo de la empresa también ve su agenda', async () => {
    prisma.userCompanyMembership.findFirst.mockResolvedValueOnce({ id: 1 } as never);
    const res = await call(['get', '/reservation/get/company/50'], as(8));
    expect(res.status).toBe(200);
  });

  // Rutas peligrosas que ninguna app usa: desactivadas (404) aun con sesión
  const disabled: Case[] = [
    ['get', '/user'],
    ['get', '/user/raw/7'],
    ['patch', '/user/update-rating/7', { rating: 5 }],
    ['get', '/messages'],
    ['delete', '/messages/4'],
    ['post', '/messages/fix-orphaned-proposals'],
    ['post', '/socket/broadcast', { event: 'x', message: 'y' }],
    ['post', '/socket/send-to-user/9', { event: 'x', message: 'y' }],
    ['post', '/socket/send-message', {}],
    ['patch', '/sale/12', {}],
    ['delete', '/sale/12'],
    ['delete', '/job-proposal/1'],
    ['post', '/notification/create', {}],
    ['post', '/storage/create-bucket', { bucketName: 'x' }],
    ['post', '/storage/upload-test', {}],
    ['get', '/storage/buckets'],
  ];
  it.each(disabled)('%s %s: desactivada (nunca se ejecuta)', async (...c) => {
    const res = await call(c as Case, as(7));
    // 404 por estar desactivada (o 400 si la validación del cuerpo la frena antes): nunca 2xx
    expect([400, 404]).toContain(res.status);
  });

  // Rutas que siguen públicas a propósito (registro, perfil público, búsqueda, disponibilidad)
  it.each([
    ['get', '/user/public-profile/7'],
    ['post', '/user/search', { page: 1 }],
    ['get', '/company/get-by-id/5'],
    ['get', '/reservation/busy/7'],
    ['get', '/personnel/get-by-catalog-item/3'],
  ] as Case[])('%s %s: sigue pública', async (...c) => {
    const res = await call(c as Case);
    expect(res.status).not.toBe(401);
  });
});
