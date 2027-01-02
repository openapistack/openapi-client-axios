import path from 'path';
import fs from 'fs';
import { rest } from 'msw'
import { setupServer } from 'msw/node'
import MockAdapter from 'axios-mock-adapter';
import { definition, baseURL, baseURLV2, baseURLAlternative, baseURLWithVariableResolved, createDefinition } from './__tests__/fixtures';
import { OpenAPIClientAxios, OpenAPIClient } from './client';
import axios, { AxiosResponse } from 'axios';

const testsDir = path.join(__dirname, '.', '__tests__');

const examplePetAPIJSON = path.join(testsDir, 'resources', 'example-pet-api.openapi.json');
const examplePetAPIYAML = path.join(testsDir, 'resources', 'example-pet-api.openapi.yml');

const server = setupServer(
  rest.get('http://localhost/example-pet-api.openapi.json', (_req, res, ctx) => {  
    return res(ctx.body(fs.readFileSync(examplePetAPIJSON)), ctx.set('Content-Type', 'application/json'));
  }),
  rest.get('http://localhost/example-pet-api.openapi.yml', (_req, res, ctx) => {  
    return res(ctx.body(fs.readFileSync(examplePetAPIYAML)), ctx.set('Content-Type', 'application/yaml'));
  })
);

beforeAll(() => server.listen());

describe('OpenAPIClientAxios', () => {
  const checkHasOperationMethods = (client: OpenAPIClient) => {
    expect(client).toHaveProperty('getPets');
    expect(client).toHaveProperty('createPet');
    expect(client).toHaveProperty('getPetById');
    expect(client).toHaveProperty('replacePetById');
    expect(client).toHaveProperty('updatePetById');
    expect(client).toHaveProperty('deletePetById');
    expect(client).toHaveProperty('getOwnerByPetId');
    expect(client).toHaveProperty('getPetOwner');
    expect(client).toHaveProperty('getPetsMeta');
    expect(client).toHaveProperty('getPetsRelative');
  };

  describe('init', () => {
    test('can be initalised with a valid OpenAPI document as JS Object', async () => {
      const api = new OpenAPIClientAxios({ definition });
      await api.init();
      expect(api.initialized).toEqual(true);
      expect(api.client.api).toBe(api);
      checkHasOperationMethods(api.client);
    });

    test('operation method names are configurable', async () => {
      const api = new OpenAPIClientAxios({
        definition,
        transformOperationName: (operation) => operation.toUpperCase(),
      });
      await api.init();

      expect(api.client).toHaveProperty('GETPETS');
      expect(api.client).toHaveProperty('CREATEPET');
      expect(api.client).toHaveProperty('GETPETBYID');
    });

    test('does not pollute Object.prototype via a __proto__ paths key', async () => {
      const api = new OpenAPIClientAxios({ definition, quick: true });
      await api.init();
      const hostile = JSON.parse(
        '{"openapi":"3.0.0","info":{"title":"t","version":"1.0.0"},"paths":{"/pets":{"get":{"operationId":"getPets"}},"__proto__":{"get":{"operationId":"p1"}}}}',
      );
      api.definition = hostile;
      try {
        api.createAxiosInstance();
        expect(Object.prototype.hasOwnProperty('get')).toBe(false);
      } finally {
        delete (Object.prototype as any).get;
      }
    });

    test('does not overwrite axios request with a colliding operationId', async () => {
      const api = new OpenAPIClientAxios({
        definition: {
          openapi: '3.0.0',
          info: { title: 't', version: '1.0.0' },
          paths: {
            '/pets': {
              get: {
                operationId: 'request',
                responses: { '200': { description: 'ok' } },
              },
            },
          },
        } as any,
        quick: true,
      });
      const client = await api.init();
      expect(typeof client.request).toBe('function');
      expect(client).not.toHaveProperty('getPets');
    });

    test('does not overwrite axios interceptors with a colliding operationId', async () => {
      const api = new OpenAPIClientAxios({
        definition: {
          openapi: '3.0.0',
          info: { title: 't', version: '1.0.0' },
          paths: {
            '/pets': {
              get: {
                operationId: 'interceptors',
                responses: { '200': { description: 'ok' } },
              },
            },
          },
        } as any,
        quick: true,
      });
      const client = await api.init();
      expect(client.interceptors).toBeDefined();
      expect(typeof client.interceptors.request.use).toBe('function');
    });

    test('dereferences the input document', async () => {
      const api = new OpenAPIClientAxios({ definition });
      await api.init();
      expect(JSON.stringify(api.inputDocument)).toMatch('$ref');
      expect(JSON.stringify(api.definition)).not.toMatch('$ref');
    });

    test('can be initialized using a valid YAML file', async () => {
      const api = new OpenAPIClientAxios({ definition: 'http://localhost/example-pet-api.openapi.yml' });
      await api.init();
      expect(api.initialized).toEqual(true);
      expect(api.client.api).toBe(api);
      checkHasOperationMethods(api.client);
    });

    test('can be initialized using a valid JSON file', async () => {
      const api = new OpenAPIClientAxios({ definition: 'http://localhost/example-pet-api.openapi.json' });
      await api.init();
      expect(api.initialized).toEqual(true);
      expect(api.client.api).toBe(api);
      checkHasOperationMethods(api.client);
    });

    test('can be initialized using alternative server using index', async () => {
      const api = new OpenAPIClientAxios({ definition, withServer: 1 });
      await api.init();
      expect(api.getBaseURL()).toEqual(baseURLAlternative);
      expect(api.client.api).toBe(api);
      checkHasOperationMethods(api.client);
    });

    test('can be initialized using alternative server using description', async () => {
      const api = new OpenAPIClientAxios({ definition, withServer: 'Alternative server' });
      await api.init();
      expect(api.getBaseURL()).toEqual(baseURLAlternative);
      expect(api.client.api).toBe(api);
      checkHasOperationMethods(api.client);
    });

    test('can be initialized using alternative server with variable in baseURL', async () => {
      const api = new OpenAPIClientAxios({
        definition,
        withServer: 2,
        baseURLVariables: { foo2: 'bar2a', foo3: 1 },
      });
      await api.init();
      expect(api.getBaseURL()).toEqual(baseURLWithVariableResolved);
      expect(api.client.api).toBe(api);
      checkHasOperationMethods(api.client);
    });

    test('uses baseURLVariables for server variables without an enum', async () => {
      const api = new OpenAPIClientAxios({
        definition,
        withServer: {
          url: 'https://{tenant}.example.com:{port}/{basePath}',
          variables: { tenant: { default: 'demo' }, port: { default: '443' }, basePath: { default: 'v1' } },
        },
        baseURLVariables: { tenant: 'acme', port: 8443 },
      });
      await api.init();
      expect(api.getBaseURL()).toEqual('https://acme.example.com:8443/v1');
    });

    test('can be initialized using alternative server using object', async () => {
      const url = 'http://examplde.com/v5';
      const api = new OpenAPIClientAxios({ definition, withServer: { url } });
      await api.init();
      expect(api.getBaseURL()).toEqual(url);
      expect(api.client.api).toBe(api);
      checkHasOperationMethods(api.client);
    });

    test('can be initialized using default baseUrl resolver', async () => {
      const api = new OpenAPIClientAxios({ definition });
      await api.init();
      expect(api.getBaseURL()).toEqual(baseURL);
      expect(api.client.api).toBe(api);
      checkHasOperationMethods(api.client);
    });
  });

  describe('withServer', () => {
    test('can set default server as object', async () => {
      const api = new OpenAPIClientAxios({ definition });
      await api.init();
      expect(api.getBaseURL()).toEqual(baseURL);
      const newServer = {
        url: 'http://example.com/apiv4',
        description: 'example api v4',
      };
      api.withServer(newServer);
      expect(api.getBaseURL()).toEqual(newServer.url);
    });

    test('can set default server by using description', async () => {
      const api = new OpenAPIClientAxios({ definition });
      await api.init();
      expect(api.getBaseURL()).toEqual(baseURL);
      const newServer = 'Alternative server';
      api.withServer(newServer);
      expect(api.getBaseURL()).toEqual(baseURLAlternative);
    });

    test('can set default server by index', async () => {
      const api = new OpenAPIClientAxios({ definition });
      await api.init();
      expect(api.getBaseURL()).toEqual(baseURL);
      const newServer = 1;
      api.withServer(newServer);
      expect(api.getBaseURL()).toEqual(baseURLAlternative);
    });

    test('can set default server with variables', async () => {
      const api = new OpenAPIClientAxios({ definition });
      await api.init();
      expect(api.getBaseURL()).toEqual(baseURL);
      const newServer = 2;
      const newServerVars = { foo2: 'bar2a', foo3: 1 };
      api.withServer(newServer, newServerVars);
      expect(api.getBaseURL()).toEqual(baseURLWithVariableResolved);
    });
  });

  describe('initSync', () => {
    test('can be initialized synchronously with a valid OpenAPI document as JS Object', () => {
      const api = new OpenAPIClientAxios({ definition });
      api.initSync();
      expect(api.initialized).toEqual(true);
      expect(api.client.api).toBe(api);
      checkHasOperationMethods(api.client);
    });

    test('dereferences the input document', () => {
      const api = new OpenAPIClientAxios({ definition });
      api.initSync();
      expect(JSON.stringify(api.inputDocument)).toMatch('$ref');
      expect(JSON.stringify(api.definition)).not.toMatch('$ref');
    });

    test('throws an error when initialized using a URL', () => {
      const api = new OpenAPIClientAxios({ definition: '/example-pet-api.openapi.json' });
      expect(api.initSync).toThrowError();
    });

    test('does not retain the definition of a discarded client', async () => {
      const gc = (global as { gc?: () => void }).gc;
      expect(gc).toBeDefined();

      const createDiscardedClient = () => {
        const fresh = JSON.parse(JSON.stringify(definition));
        new OpenAPIClientAxios({ definition: fresh }).initSync();
        return new WeakRef(fresh);
      };
      const ref = createDiscardedClient();

      await new Promise((resolve) => setImmediate(resolve));
      gc!();

      expect(ref.deref()).toBeUndefined();
    });
  });

  describe('client', () => {
    test('has set default baseURL to the first server in config', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();
      expect(client.defaults.baseURL).toBe(baseURL);
    });

    test('can override axios default config', async () => {
      const api = new OpenAPIClientAxios({
        definition,
        axiosConfigDefaults: { maxRedirects: 1, withCredentials: true },
      });
      const client = await api.init();
      expect(client.defaults.maxRedirects).toBe(1);
      expect(client.defaults.withCredentials).toBe(true);
    });

    test('request defaults from user-provided axios instance are not modified', async () => {
      const userRequestTransformer = (data: object, headers?: object) => data;
      const userResponseTransformer = (data: object) => data;
      const userParamsSerializer = () => "";
      const userAdapter = () => new Promise<AxiosResponse<any, any>>(() => ({}));
      const userOnUploadProgress = () => {};
      const userOnDownloadProgress = () => {};
      const userValidateStatus = () => true;
      const userCancelToken = new axios.CancelToken(() => {});

      const userAxiosInstance = axios.create({
        url: '/hello',
        method: 'post',
        baseURL: 'https://some-domain.com/api',
        transformRequest: userRequestTransformer,
        transformResponse: userResponseTransformer,
        headers: {'X-Requested-With': 'fake'},
        params: {
          ID: 123456789,
        },
        paramsSerializer: userParamsSerializer,
        data: {
          hello: 'world',
        },
        timeout: 1234,
        withCredentials: true,
        adapter: userAdapter,
        auth: {
          username: 'fake',
          password: 'fakepassword'
        },
        responseType: 'stream',
        responseEncoding: 'fakeEncoding',
        xsrfCookieName: 'HELLO-WORLD',
        xsrfHeaderName: 'HELLO-WORLD-2',
        onUploadProgress: userOnUploadProgress,
        onDownloadProgress: userOnDownloadProgress,
        maxContentLength: 1234,
        maxBodyLength: 5678,
        validateStatus: userValidateStatus,
        maxRedirects: 99,
        socketPath: '/fake/path/example',
        proxy: {
          host: '1.2.3.4',
          port: 9876,
          auth: {
            username: 'anotherFakeUsername',
            password: 'anotherFakePassword'
          }
        },
        cancelToken: userCancelToken,
        decompress: false
      });

      const api = new OpenAPIClientAxios({
        definition,
        axiosInstance: userAxiosInstance,
      });
      const client = await api.init();
      const d = client.defaults;

      expect(d.url).toBe('/hello');
      expect(d.method).toBe('post');
      expect(d.baseURL).toBe('https://some-domain.com/api');
      expect(d.transformRequest).toBe(userRequestTransformer);
      expect(d.transformResponse).toBe(userResponseTransformer);
      expect((d.headers as unknown as Record<string, unknown>)['X-Requested-With']).toBe('fake');
      expect(d.params.ID).toBe(123456789);
      expect(d.paramsSerializer).toBe(userParamsSerializer);
      expect(d.data.hello).toBe('world');
      expect(d.timeout).toBe(1234);
      expect(d.withCredentials).toBe(true);
      expect(d.adapter).toBe(userAdapter);
      expect(d.auth).toEqual({
        username: 'fake',
        password: 'fakepassword'
      }),
      expect(d.responseType).toBe('stream');
      expect(d.responseEncoding).toBe('fakeEncoding');
      expect(d.xsrfCookieName).toBe('HELLO-WORLD');
      expect(d.xsrfHeaderName).toBe('HELLO-WORLD-2');
      expect(d.onUploadProgress).toBe(userOnUploadProgress);
      expect(d.onDownloadProgress).toBe(userOnDownloadProgress);
      expect(d.maxContentLength).toBe(1234);
      expect(d.maxBodyLength).toBe(5678);
      expect(d.validateStatus).toBe(userValidateStatus);
      expect(d.maxRedirects).toBe(99);
      expect(d.socketPath).toBe('/fake/path/example');
      expect(d.proxy).toEqual({
          host: '1.2.3.4',
          port: 9876,
          auth: {
            username: 'anotherFakeUsername',
            password: 'anotherFakePassword'
          },
      });
      expect(d.cancelToken).toBe(userCancelToken);
      expect(d.decompress).toBe(false);
    });
  });

  describe('operation methods', () => {
    test('getPets() calls GET /pets', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const mockResponse = [{ id: 1, name: 'Garfield' }];
      const mockHandler = jest.fn((config) => [200, mockResponse]);
      mock.onGet('/pets').reply((config) => mockHandler(config));

      const res = await client.getPets();
      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalled();
    });

    test("getPets({ q: 'cats' }) calls GET /pets?q=cats", async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const mockResponse = [{ id: 1, name: 'Garfield' }];
      const mockHandler = jest.fn((config) => [200, mockResponse]);
      mock.onGet('/pets').reply((config) => mockHandler(config));

      const params = { q: 'cats ' };
      const res = await client.getPets(params);

      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalled();
      const mockContext = mockHandler.mock.calls[mockHandler.mock.calls.length - 1][0];
      expect(mockContext.params).toEqual(params);
    });

    test("getPets({ q: ['cats', 'dogs'] }) calls GET /pets?q=cats&q=dogs", async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const mockResponse = [{ id: 1, name: 'Garfield' }];
      const mockHandler = jest.fn((config) => [200, mockResponse]);
      mock.onGet('/pets').reply((config) => mockHandler(config));

      const params = { q: ['cats', 'dogs'] };
      const res = await client.getPets(params);
      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalled();
      const mockContext = mockHandler.mock.calls[mockHandler.mock.calls.length - 1][0];
      expect(mockContext.params).toEqual(params);
    });

    test('getPetById({ petId: 1 }) calls GET /pets/1', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const mockResponse = { id: 1, name: 'Garfield' };
      const mockHandler = jest.fn((config) => [200, mockResponse]);
      mock.onGet('/pets/1').reply((config) => mockHandler(config));

      const res = await client.getPetById({ petId: 1 });
      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalled();
    });

    test('getPetById(1) calls GET /pets/1', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const mockResponse = { id: 1, name: 'Garfield' };
      const mockHandler = jest.fn((config) => [200, mockResponse]);
      mock.onGet('/pets/1').reply((config) => mockHandler(config));

      const res = await client.getPetById(1);
      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalled();
    });

    test('getPetById({ petId: 1 }) calls GET /pets/1', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const mockResponse = { id: 1, name: 'Garfield' };
      const mockHandler = jest.fn((config) => [200, mockResponse]);
      mock.onGet('/pets/1').reply((config) => mockHandler(config));

      const res = await client.getPetById({ petId: 1 });
      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalled();
    });

    test('getPetById({ petId: 1, "x-petshop-id": "test-shop" }) calls GET /pets/1 with request header', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const mockResponse = { id: 1, name: 'Garfield' };
      const mockHandler = jest.fn((config) => [200, mockResponse]);
      mock.onGet('/pets/1').reply((config) => mockHandler(config));

      const res = await client.getPetById({ petId: 1, 'x-petshop-id': 'test-shop' });
      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalledWith(expect.objectContaining({ headers: expect.objectContaining({ 'x-petshop-id': 'test-shop' }) }))
    });

    test('getPetById({ petId: 1, "x-petshop-id": "test-shop" }) calls GET /pets/1 with request header and extern config', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const mockResponse = { id: 1, name: 'Garfield' };
      const mockHandler = jest.fn((config) => [200, mockResponse]);
      mock.onGet('/pets/1').reply((config) => mockHandler(config));

      const config = { headers: { authorization: 'Bearer abc' } };
      const res = await client.getPetById({ petId: 1, 'x-petshop-id': 'test-shop' }, undefined, config);
      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalledWith(
        expect.objectContaining({
          headers: expect.objectContaining({ 'x-petshop-id': 'test-shop', authorization: 'Bearer abc' }),
        }),
      );
    });

    test('getPetById([{ name: "petId", value: "1", in: "path" }]) calls GET /pets/1', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const mockResponse = { id: 1, name: 'Garfield' };
      const mockHandler = jest.fn((config) => [200, mockResponse]);
      mock.onGet('/pets/1').reply((config) => mockHandler(config));

      const res = await client.getPetById([{ name: 'petId', value: '1', in: 'path' }]);
      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalled();
    });

    test('getPetById([{ name: "petId", value: "1", in: "path" }, { name: "new", value: "2", in: "query" }]) calls GET /pets/1?new=2', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const mockResponse = { id: 1, name: 'Garfield' };
      const mockHandler = jest.fn((config) => [200, mockResponse]);
      mock.onGet('/pets/1').reply((config) => mockHandler(config));

      const res = await client.getPetById([{ name: 'petId', value: '1', in: 'path' }]);
      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalled();
    });

    test('createPet(pet) calls POST /pets with JSON payload', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const pet = { name: 'Garfield' };
      const mockResponse = { id: 1, ...pet };
      const mockHandler = jest.fn((config) => [201, mockResponse]);
      mock.onPost('/pets').reply((config) => mockHandler(config));

      const res = await client.createPet(null, pet);
      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalled();
      const mockContext = mockHandler.mock.calls[mockHandler.mock.calls.length - 1][0];
      expect(mockContext.data).toEqual(JSON.stringify(pet));
    });

    test('replacePetById(1, pet) calls PUT /pets/1 with JSON payload', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const pet = { id: 1, name: 'Garfield' };
      const mockResponse = pet;
      const mockHandler = jest.fn((config) => [200, mockResponse]);
      mock.onPut('/pets/1').reply((config) => mockHandler(config));

      const res = await client.replacePetById(1, pet);
      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalled();
      const mockContext = mockHandler.mock.calls[mockHandler.mock.calls.length - 1][0];
      expect(mockContext.data).toEqual(JSON.stringify(pet));
    });

    test('deletePetById(1) calls DELETE /pets/1', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const mockResponse = { id: 1, name: 'Garfield' };
      const mockHandler = jest.fn((config) => [200, mockResponse]);
      mock.onDelete('/pets/1').reply((config) => mockHandler(config));

      const res = await client.deletePetById(1);
      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalled();
    });

    test('getOwnerByPetId(1) calls GET /pets/1/owner', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const mockResponse = { name: 'Jon' };
      const mockHandler = jest.fn((config) => [200, mockResponse]);
      mock.onGet('/pets/1/owner').reply((config) => mockHandler(config));

      const res = await client.getOwnerByPetId(1);
      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalled();
    });

    test('getPetOwner([1, 2]) calls GET /pets/1/owner/2', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const mockResponse = { name: 'Jon' };
      const mockHandler = jest.fn((config) => [200, mockResponse]);
      mock.onGet('/pets/1/owner/2').reply((config) => mockHandler(config));

      const res = await client.getPetOwner({ petId: 1, ownerId: 2 });
      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalled();
    });

    test('getPetOwner({ petId: 1, ownerId: 2 }) calls GET /pets/1/owner/2', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const mockResponse = { name: 'Jon' };
      const mockHandler = jest.fn((config) => [200, mockResponse]);
      mock.onGet('/pets/1/owner/2').reply((config) => mockHandler(config));

      const res = await client.getPetOwner({ petId: 1, ownerId: 2 });
      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalled();
    });

    test('getPetsMeta() calls GET /pets/meta', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const mockResponse = { totalPets: 10 };
      const mockHandler = jest.fn((config) => [200, mockResponse]);
      mock.onGet('/pets/meta').reply((config) => mockHandler(config));

      const res = await client.getPetsMeta();
      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalled();
    });

    test('getPetsRelative() calls GET /v2/pets/relative', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const mockHandler = jest.fn((config) => [200, config.baseURL]);
      mock.onGet('/pets/relative').reply((config) => mockHandler(config));

      const res = await client.getPetsRelative();
      expect(res.data).toEqual(baseURLV2);
      expect(mockHandler).toBeCalled();
    });
  });

  describe('paths dictionary', () => {
    test(`paths['/pets'].get() calls GET /pets`, async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const mockResponse = [{ id: 1, name: 'Garfield' }];
      const mockHandler = jest.fn((config) => [200, mockResponse]);
      mock.onGet('/pets').reply((config) => mockHandler(config));

      const res = await client.paths['/pets'].get();
      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalled();
    });

    test(`paths['/pets/{petId}'].get(1) calls GET /pets/1`, async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const mockResponse = { id: 1, name: 'Garfield' };
      const mockHandler = jest.fn((config) => [200, mockResponse]);
      mock.onGet('/pets/1').reply((config) => mockHandler(config));

      const res = await client.paths['/pets/{petId}'].get(1);
      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalled();
    });

    test(`paths['/pets'].post() calls POST /pets`, async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const pet = { name: 'Garfield' };
      const mockResponse = { id: 1, ...pet };
      const mockHandler = jest.fn((config) => [201, mockResponse]);
      mock.onPost('/pets').reply((config) => mockHandler(config));

      const res = await client.paths['/pets'].post(null, pet);
      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalled();
      const mockContext = mockHandler.mock.calls[mockHandler.mock.calls.length - 1][0];
      expect(mockContext.data).toEqual(JSON.stringify(pet));
    });

    test(`paths['/pets/{petId}'].put(1) calls PUT /pets/1`, async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const pet = { id: 1, name: 'Garfield' };
      const mockResponse = pet;
      const mockHandler = jest.fn((config) => [200, mockResponse]);
      mock.onPut('/pets/1').reply((config) => mockHandler(config));

      const res = await client.paths['/pets/{petId}'].put(1, pet);
      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalled();
      const mockContext = mockHandler.mock.calls[mockHandler.mock.calls.length - 1][0];
      expect(mockContext.data).toEqual(JSON.stringify(pet));
    });

    test(`paths['/pets/{petId}'].delete(1) calls DELETE /pets/1`, async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const mockResponse = { id: 1, name: 'Garfield' };
      const mockHandler = jest.fn((config) => [200, mockResponse]);
      mock.onDelete('/pets/1').reply((config) => mockHandler(config));

      const res = await client.paths['/pets/{petId}'].delete(1);
      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalled();
    });

    test(`paths['/pets/{petId}/owner/{ownerId}'].get({ petId: 1, ownerId: 2 }) calls GET /pets/1/owner/2`, async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const mockResponse = { name: 'Jon' };
      const mockHandler = jest.fn((config) => [200, mockResponse]);
      mock.onGet('/pets/1/owner/2').reply((config) => mockHandler(config));

      const res = await client.paths['/pets/{petId}/owner/{ownerId}'].get({ petId: 1, ownerId: 2 });
      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalled();
    });
  });

  describe('getRequestConfigForOperation()', () => {
    test('getPets() calls GET /pets', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();
      const config = api.getRequestConfigForOperation('getPets', []);

      expect(config.method).toEqual('get');
      expect(config.path).toEqual('/pets');
    });

    test('getPets({ q: "cat" }) calls GET /pets?q=cat', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();
      const config = api.getRequestConfigForOperation('getPets', [{ q: 'cat' }]);

      expect(config.method).toEqual('get');
      expect(config.path).toEqual('/pets');
      expect(config.url).toMatch('/pets?q=cat');
      expect(config.query).toEqual({ q: 'cat' });
      expect(config.queryString).toEqual('q=cat');
    });

    test('getPets({ q: ["cat"] }) calls GET /pets?q=cat', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();
      const config = api.getRequestConfigForOperation('getPets', [{ q: ['cat'] }]);

      expect(config.method).toEqual('get');
      expect(config.path).toEqual('/pets');
      expect(config.url).toMatch('/pets?q=cat');
      expect(config.query).toEqual({ q: ['cat'] });
      expect(config.queryString).toEqual('q=cat');
    });

    test('getPetById({ petId: 1 }) calls GET /pets/1', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();
      const config = api.getRequestConfigForOperation('getPetById', [{ petId: 1 }]);

      expect(config.method).toEqual('get');
      expect(config.path).toEqual('/pets/1');
      expect(config.pathParams).toEqual({ petId: '1' });
    });

    test('getPetById(1) calls GET /pets/1', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();
      const config = api.getRequestConfigForOperation('getPetById', [1]);

      expect(config.method).toEqual('get');
      expect(config.path).toEqual('/pets/1');
      expect(config.pathParams).toEqual({ petId: '1' });
    });

    test('createPet(null, pet) calls POST /pets with JSON payload', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();
      const pet = { name: 'Garfield' };
      const config = api.getRequestConfigForOperation('createPet', [null, pet]);

      expect(config.method).toEqual('post');
      expect(config.path).toEqual('/pets');
      expect(config.payload).toEqual(pet);
    });

    test('replacePetById(1, pet) calls PUT /pets/1 with JSON payload', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();
      const pet = { id: 1, name: 'Garfield' };
      const config = api.getRequestConfigForOperation('replacePetById', [1, pet]);

      expect(config.method).toEqual('put');
      expect(config.path).toEqual('/pets/1');
      expect(config.pathParams).toEqual({ petId: '1' });
      expect(config.payload).toEqual(pet);
    });

    test('deletePetById(1) calls DELETE /pets/1', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();
      const config = api.getRequestConfigForOperation('deletePetById', [1]);

      expect(config.method).toEqual('delete');
      expect(config.path).toEqual('/pets/1');
      expect(config.pathParams).toEqual({ petId: '1' });
    });

    test('getOwnerByPetId(1) calls GET /pets/1/owner', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();
      const config = api.getRequestConfigForOperation('getOwnerByPetId', [1]);

      expect(config.method).toEqual('get');
      expect(config.path).toEqual('/pets/1/owner');
      expect(config.pathParams).toEqual({ petId: '1' });
    });

    test('getPetOwner({ petId: 1, ownerId: 2 }) calls GET /pets/1/owner/2', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();
      const config = api.getRequestConfigForOperation('getPetOwner', [{ petId: 1, ownerId: 2 }]);

      expect(config.method).toEqual('get');
      expect(config.path).toEqual('/pets/1/owner/2');
      expect(config.pathParams).toEqual({ petId: '1', ownerId: '2' });
    });

    test('getPetsMeta() calls GET /pets/meta', async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();
      const config = api.getRequestConfigForOperation('getPetsMeta', []);

      expect(config.method).toEqual('get');
      expect(config.path).toEqual('/pets/meta');
    });

    test('should url encode path parameters', async () => {
      const api = new OpenAPIClientAxios({ definition: createDefinition({
        paths: {
          '/discounts/{name}': {
            get: {
              operationId: 'getDiscount',
              parameters: [{ name: 'name', in: 'path', required: true, schema: { type: 'string' } }],
              responses: { '200': { description: 'ok' } } },
            }
          }
      })});
      const client = await api.init();
      const config = api.getRequestConfigForOperation('getDiscount', ['20% / 30% off']);
      expect(config.path).toEqual('/discounts/20%25%20%2F%2030%25%20off');
    });

    test('operation security overrides global security with an empty list', async () => {
      const api = new OpenAPIClientAxios({ definition: createDefinition({
        security: [{ bearerAuth: [] }],
        paths: {
          '/public': {
            get: {
              operationId: 'getPublic',
              security: [],
              responses: { '200': { description: 'ok' } },
            },
          },
        },
      })});
      await api.init();

      const operation = api.getOperation('getPublic');
      expect(operation?.security).toEqual([]);
    });
  });

  describe('query parameter array serialization', () => {
    test('array query param with default style (form, explode: true) serializes as repeated params', async () => {
      const api = new OpenAPIClientAxios({ definition: createDefinition({
        paths: {
          '/items': {
            get: {
              operationId: 'getItems',
              parameters: [{
                name: 'id',
                in: 'query',
                schema: { type: 'array', items: { type: 'integer' } },
                // default is style: 'form', explode: true
              }],
              responses: { '200': { description: 'ok' } }
            }
          }
        }
      })});
      await api.init();
      const config = api.getRequestConfigForOperation('getItems', [{ id: [3, 4, 5] }]);
      expect(config.queryString).toEqual('id=3&id=4&id=5');
    });

    test('array query param with style: form, explode: false serializes as comma-separated', async () => {
      const api = new OpenAPIClientAxios({ definition: createDefinition({
        paths: {
          '/items': {
            get: {
              operationId: 'getItems',
              parameters: [{
                name: 'id',
                in: 'query',
                schema: { type: 'array', items: { type: 'integer' } },
                style: 'form',
                explode: false
              }],
              responses: { '200': { description: 'ok' } }
            }
          }
        }
      })});
      await api.init();
      const config = api.getRequestConfigForOperation('getItems', [{ id: [3, 4, 5] }]);
      expect(config.queryString).toEqual('id=3,4,5');
    });

    test('array query param with style: spaceDelimited serializes as space-separated', async () => {
      const api = new OpenAPIClientAxios({ definition: createDefinition({
        paths: {
          '/items': {
            get: {
              operationId: 'getItems',
              parameters: [{
                name: 'id',
                in: 'query',
                schema: { type: 'array', items: { type: 'integer' } },
                style: 'spaceDelimited',
                explode: false
              }],
              responses: { '200': { description: 'ok' } }
            }
          }
        }
      })});
      await api.init();
      const config = api.getRequestConfigForOperation('getItems', [{ id: [3, 4, 5] }]);
      expect(config.queryString).toEqual('id=3%204%205');
    });

    test('array query param with style: pipeDelimited serializes as pipe-separated', async () => {
      const api = new OpenAPIClientAxios({ definition: createDefinition({
        paths: {
          '/items': {
            get: {
              operationId: 'getItems',
              parameters: [{
                name: 'id',
                in: 'query',
                schema: { type: 'array', items: { type: 'integer' } },
                style: 'pipeDelimited',
                explode: false
              }],
              responses: { '200': { description: 'ok' } }
            }
          }
        }
      })});
      await api.init();
      const config = api.getRequestConfigForOperation('getItems', [{ id: [3, 4, 5] }]);
      expect(config.queryString).toEqual('id=3%7C4%7C5');
    });

    test('object query param with style: deepObject serializes with bracket notation', async () => {
      const api = new OpenAPIClientAxios({ definition: createDefinition({
        paths: {
          '/users': {
            get: {
              operationId: 'getUsers',
              parameters: [{
                name: 'filter',
                in: 'query',
                schema: { type: 'object' },
                style: 'deepObject',
                explode: true
              }],
              responses: { '200': { description: 'ok' } }
            }
          }
        }
      })});
      await api.init();
      const config = api.getRequestConfigForOperation('getUsers', [{ filter: { role: 'admin', firstName: 'Alex' } }]);
      expect(config.queryString).toMatch(/filter\[role\]=admin/);
      expect(config.queryString).toMatch(/filter\[firstName\]=Alex/);
    });

    test('object query param with style: form, explode: true serializes as flat params', async () => {
      const api = new OpenAPIClientAxios({ definition: createDefinition({
        paths: {
          '/users': {
            get: {
              operationId: 'getUsers',
              parameters: [{
                name: 'filter',
                in: 'query',
                schema: { type: 'object' },
                style: 'form',
                explode: true
              }],
              responses: { '200': { description: 'ok' } }
            }
          }
        }
      })});
      await api.init();
      const config = api.getRequestConfigForOperation('getUsers', [{ filter: { role: 'admin', firstName: 'Alex' } }]);
      expect(config.queryString).toMatch(/role=admin/);
      expect(config.queryString).toMatch(/firstName=Alex/);
    });

    test('object query param with style: form, explode: false serializes as comma-separated key-value pairs', async () => {
      const api = new OpenAPIClientAxios({ definition: createDefinition({
        paths: {
          '/users': {
            get: {
              operationId: 'getUsers',
              parameters: [{
                name: 'filter',
                in: 'query',
                schema: { type: 'object' },
                style: 'form',
                explode: false
              }],
              responses: { '200': { description: 'ok' } }
            }
          }
        }
      })});
      await api.init();
      const config = api.getRequestConfigForOperation('getUsers', [{ filter: { role: 'admin', firstName: 'Alex' } }]);
      expect(config.queryString).toMatch(/filter=role,admin,firstName,Alex/);
    });

    test('array of strings with special characters is properly encoded', async () => {
      const api = new OpenAPIClientAxios({ definition: createDefinition({
        paths: {
          '/items': {
            get: {
              operationId: 'getItems',
              parameters: [{
                name: 'tags',
                in: 'query',
                schema: { type: 'array', items: { type: 'string' } },
                style: 'form',
                explode: true
              }],
              responses: { '200': { description: 'ok' } }
            }
          }
        }
      })});
      await api.init();
      const config = api.getRequestConfigForOperation('getItems', [{ tags: ['foo bar', 'baz&qux'] }]);
      expect(config.queryString).toEqual('tags=foo%20bar&tags=baz%26qux');
    });
  });

  describe('path parameter serialization', () => {
    test('array path param with default style (simple, explode: false) serializes as comma-separated', async () => {
      const api = new OpenAPIClientAxios({
        definition: createDefinition({
          paths: {
            '/b/{ids}': {
              get: {
                operationId: 'getB',
                parameters: [
                  {
                    name: 'ids',
                    in: 'path',
                    required: true,
                    schema: { type: 'array', items: { type: 'integer' } },
                    // default is style: 'simple', explode: false
                  },
                ],
                responses: { '200': { description: 'ok' } },
              },
            },
          },
        }),
      });
      await api.init();
      const config = api.getRequestConfigForOperation('getB', [{ ids: [3, 4, 5] }]);
      expect(config.path).toEqual('/b/3,4,5');
    });

    test('object path param with default style (simple, explode: false) serializes as comma-separated key-value pairs', async () => {
      const api = new OpenAPIClientAxios({
        definition: createDefinition({
          paths: {
            '/c/{obj}': {
              get: {
                operationId: 'getC',
                parameters: [
                  {
                    name: 'obj',
                    in: 'path',
                    required: true,
                    schema: { type: 'object' },
                    // default is style: 'simple', explode: false
                  },
                ],
                responses: { '200': { description: 'ok' } },
              },
            },
          },
        }),
      });
      await api.init();
      const config = api.getRequestConfigForOperation('getC', [{ obj: { role: 'admin', firstName: 'Alex' } }]);
      expect(config.path).toEqual('/c/role,admin,firstName,Alex');
    });

    test('object path param with style: simple, explode: true serializes as comma-separated key=value pairs', async () => {
      const api = new OpenAPIClientAxios({
        definition: createDefinition({
          paths: {
            '/c/{obj}': {
              get: {
                operationId: 'getC',
                parameters: [
                  {
                    name: 'obj',
                    in: 'path',
                    required: true,
                    schema: { type: 'object' },
                    style: 'simple',
                    explode: true,
                  },
                ],
                responses: { '200': { description: 'ok' } },
              },
            },
          },
        }),
      });
      await api.init();
      const config = api.getRequestConfigForOperation('getC', [{ obj: { role: 'admin', firstName: 'Alex' } }]);
      expect(config.path).toEqual('/c/role=admin,firstName=Alex');
    });

    test('object path param with a string toString property serializes without invoking it as a function', async () => {
      const api = new OpenAPIClientAxios({
        definition: createDefinition({
          paths: {
            '/c/{obj}': {
              get: {
                operationId: 'getC',
                parameters: [
                  {
                    name: 'obj',
                    in: 'path',
                    required: true,
                    schema: { type: 'object' },
                    // default is style: 'simple', explode: false
                  },
                ],
                responses: { '200': { description: 'ok' } },
              },
            },
          },
        }),
      });
      await api.init();
      const config = api.getRequestConfigForOperation('getC', [{ obj: { toString: 'literal', role: 'admin' } }]);
      expect(config.path).toEqual('/c/toString,literal,role,admin');
      expect(config.pathParams).toEqual({ obj: 'toString,literal,role,admin' });
    });

    test('array path param with style: label, explode: false serializes as dot-prefixed comma-separated values', async () => {
      const api = new OpenAPIClientAxios({
        definition: createDefinition({
          paths: {
            '/d/{id}': {
              get: {
                operationId: 'getD',
                parameters: [
                  {
                    name: 'id',
                    in: 'path',
                    required: true,
                    schema: { type: 'array', items: { type: 'integer' } },
                    style: 'label',
                    explode: false,
                  },
                ],
                responses: { '200': { description: 'ok' } },
              },
            },
          },
        }),
      });
      await api.init();
      const config = api.getRequestConfigForOperation('getD', [{ id: [3, 4, 5] }]);
      expect(config.path).toEqual('/d/.3,4,5');
    });

    test('array path param with style: label, explode: true serializes as dot-separated values', async () => {
      const api = new OpenAPIClientAxios({
        definition: createDefinition({
          paths: {
            '/d/{id}': {
              get: {
                operationId: 'getD',
                parameters: [
                  {
                    name: 'id',
                    in: 'path',
                    required: true,
                    schema: { type: 'array', items: { type: 'integer' } },
                    style: 'label',
                    explode: true,
                  },
                ],
                responses: { '200': { description: 'ok' } },
              },
            },
          },
        }),
      });
      await api.init();
      const config = api.getRequestConfigForOperation('getD', [{ id: [3, 4, 5] }]);
      expect(config.path).toEqual('/d/.3.4.5');
    });

    test('array path param with style: matrix, explode: true serializes as repeated ;name=value pairs', async () => {
      const api = new OpenAPIClientAxios({
        definition: createDefinition({
          paths: {
            '/e/{id}': {
              get: {
                operationId: 'getE',
                parameters: [
                  {
                    name: 'id',
                    in: 'path',
                    required: true,
                    schema: { type: 'array', items: { type: 'integer' } },
                    style: 'matrix',
                    explode: true,
                  },
                ],
                responses: { '200': { description: 'ok' } },
              },
            },
          },
        }),
      });
      await api.init();
      const config = api.getRequestConfigForOperation('getE', [{ id: [3, 4, 5] }]);
      expect(config.path).toEqual('/e/;id=3;id=4;id=5');
    });

    test('array path param with style: matrix, explode: false serializes as ;name=comma-separated values', async () => {
      const api = new OpenAPIClientAxios({
        definition: createDefinition({
          paths: {
            '/e/{id}': {
              get: {
                operationId: 'getE',
                parameters: [
                  {
                    name: 'id',
                    in: 'path',
                    required: true,
                    schema: { type: 'array', items: { type: 'integer' } },
                    style: 'matrix',
                    explode: false,
                  },
                ],
                responses: { '200': { description: 'ok' } },
              },
            },
          },
        }),
      });
      await api.init();
      const config = api.getRequestConfigForOperation('getE', [{ id: [3, 4, 5] }]);
      expect(config.path).toEqual('/e/;id=3,4,5');
    });

    test('path param with special characters is percent-encoded exactly once', async () => {
      const api = new OpenAPIClientAxios({
        definition: createDefinition({
          paths: {
            '/f/{name}': {
              get: {
                operationId: 'getF',
                parameters: [
                  {
                    name: 'name',
                    in: 'path',
                    required: true,
                    schema: { type: 'string' },
                  },
                ],
                responses: { '200': { description: 'ok' } },
              },
            },
          },
        }),
      });
      await api.init();
      const config = api.getRequestConfigForOperation('getF', [{ name: 'a b/c%d$e' }]);
      expect(config.path).toEqual('/f/a%20b%2Fc%25d%24e');
    });

    test('array path param items with special characters are percent-encoded exactly once', async () => {
      const api = new OpenAPIClientAxios({
        definition: createDefinition({
          paths: {
            '/b/{ids}': {
              get: {
                operationId: 'getB',
                parameters: [
                  {
                    name: 'ids',
                    in: 'path',
                    required: true,
                    schema: { type: 'array', items: { type: 'string' } },
                  },
                ],
                responses: { '200': { description: 'ok' } },
              },
            },
          },
        }),
      });
      await api.init();
      const config = api.getRequestConfigForOperation('getB', [{ ids: ['a b', 'c/d'] }]);
      expect(config.path).toEqual('/b/a%20b,c%2Fd');
    });
  });

  describe('axios methods', () => {
    test("get('/pets') calls GET /pets", async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const mockResponse = [{ id: 1, name: 'Garfield' }];
      const mockHandler = jest.fn((config) => [200, mockResponse]);
      mock.onGet('/pets').reply((config) => mockHandler(config));

      const res = await client.get('/pets');
      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalled();
    });

    test("({ method: 'get', url: '/pets' }) calls GET /pets", async () => {
      const api = new OpenAPIClientAxios({ definition });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const mockResponse = [{ id: 1, name: 'Garfield' }];
      const mockHandler = jest.fn((config) => [200, mockResponse]);
      mock.onGet('/pets').reply((config) => mockHandler(config));

      const res = await client({ method: 'get', url: '/pets' });
      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalled();
    });
  });

  describe('transforms', () => {
    test('transformOperationName', async () => {
      const api = new OpenAPIClientAxios({
        definition,
        transformOperationName: (operationName) => `${operationName}V1`,
      });
      const client = await api.init();

      const mock = new MockAdapter(api.client);
      const mockResponse = { name: 'Jon' };
      const mockHandler = jest.fn((config) => [200, mockResponse]);
      mock.onGet('/pets/1/owner/2').reply((config) => mockHandler(config));

      const res = await client.getPetOwnerV1({ petId: 1, ownerId: 2 });
      expect(res.data).toEqual(mockResponse);
      expect(mockHandler).toBeCalled();
    });
  });

  test('transformOperationMethod', async () => {
    const api = new OpenAPIClientAxios({
      definition,
      transformOperationMethod: (operationMethod) => {
        return (params: any, body, config) => {
          params['petId'] = 1;
          params['ownerId'] = 2;
          return operationMethod(params, body, config);
        };
      },
    });
    const client = await api.init();

    const mock = new MockAdapter(api.client);
    const mockResponse = { name: 'Jon' };
    const mockHandler = jest.fn((config) => [200, mockResponse]);
    mock.onGet('/pets/1/owner/2').reply((config) => mockHandler(config));

    const res = await client.getPetOwner({});
    expect(res.data).toEqual(mockResponse);
    expect(mockHandler).toBeCalled();
  });

  test('transformOperationMethod based on operation', async () => {
    const api = new OpenAPIClientAxios({
      definition,
      transformOperationMethod: (operationMethod, operation) => {
        return (params: any, body, config) => {
          if (operation.operationId === 'getPetOwner') {
            params['petId'] = 1;
            params['ownerId'] = 2;
          }
          return operationMethod(params, body, config);
        };
      },
    });
    const client = await api.init();

    const mock = new MockAdapter(api.client);
    const mockResponse = { name: 'Jon' };
    const mockHandler = jest.fn((config) => [200, mockResponse]);
    mock.onGet('/pets/1/owner/2').reply((config) => mockHandler(config));

    const res = await client.getPetOwner({});
    expect(res.data).toEqual(mockResponse);
    expect(mockHandler).toBeCalled();
  });
});
