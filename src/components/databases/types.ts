export interface ExplorerColumn {
  name: string;
  dataType: string;
  udtName: string;
  isNullable: boolean;
  defaultValue: string | null;
  isPrimaryKey: boolean;
  foreignKey: {
    table: string;
    column: string;
    constraintName: string;
  } | null;
}

export interface ExplorerIndex {
  name: string;
  definition: string;
}

export interface ExplorerTable {
  name: string;
  columns: ExplorerColumn[];
  primaryKeys: string[];
  indexes: ExplorerIndex[];
}

export interface TableRowColumnMeta {
  name: string;
  dataType: string;
  udtName: string;
  isNullable: boolean;
  defaultValue: string | null;
}

export type TableRecord = Record<string, unknown> & { __ctid?: string };
