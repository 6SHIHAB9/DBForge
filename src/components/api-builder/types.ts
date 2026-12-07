export type HttpMethod = "GET" | "POST" | "PUT" | "DELETE";
export type ParamSource = "query" | "path" | "body";
export type ParamDataType = "String" | "Number" | "Boolean";

export interface ApiParameterItem {
  id: string;
  name: string;
  position: number;
  source: ParamSource;
  dataType: ParamDataType;
  required: boolean;
}

export interface ApiDefinitionItem {
  id: string;
  name: string;
  description: string;
  method: HttpMethod;
  endpoint: string;
  projectId: string;
  projectName: string;
  sqlQuery: string;
  parameters: ApiParameterItem[];
  requestBodySample: string;
  isActive: boolean;
  createdAt: string;
}
